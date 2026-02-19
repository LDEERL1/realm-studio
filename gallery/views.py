import base64
from django.core.files.base import ContentFile # Обертка для сохранения файлов
from django.shortcuts import render, redirect
from .models import Asset
from django.db.models import Q # Импортируем Q-object для сложного поиска
from .forms import AssetForm
from django.contrib import messages #import messages
from django.utils import timezone
from datetime import timedelta
from django.core.paginator import Paginator  # 1. Импорт



def home(request):
    # 1. Получаем параметры из URL (GET-запроса)
    # Если параметра нет, вернет None (или пустую строку, если мы так настроили)
    search_query = request.GET.get('q', '')
    ordering = request.GET.get('ordering', 'new')  # По умолчанию 'new'
    days = request.GET.get('days')  # Новый параметр для фильтрации по дате

    # 2. Базовый запрос: Берем ВСЕ
    assets = Asset.objects.all()

    # 3. Применяем поиск (если пользователь что-то ввел)
    if search_query:
        # icontains = Case Insensitive Contains (содержит, без учета регистра)
        assets = assets.filter(title__icontains=search_query)

    # 4. Фильтрация по дате (если передан параметр days)
    if days:
        try:
            days = int(days)
            date_threshold = timezone.now() - timedelta(days=days)
            assets = assets.filter(created_at__gte=date_threshold)
        except ValueError:
            pass  # Если days не число — просто игнорируем

    # 5. Применяем сортировку
    if ordering == 'old':
        assets = assets.order_by('created_at')  # От старых к новым
    elif ordering == 'name':
        assets = assets.order_by('title')  # По алфавиту
    else:
        # По умолчанию (new) - свежие сверху
        assets = assets.order_by('-created_at')
    # --- ПАГИНАЦИЯ (Новый код) ---
    # Режем список по 8 штук на страницу (для теста, чтобы быстрее увидеть кнопки)
    paginator = Paginator(assets, 8)

    # Получаем номер страницы из URL (например, ?page=2)
    page_number = request.GET.get('page')

    # Получаем конкретный кусочек данных (объект Page)
    page_obj = paginator.get_page(page_number)

    # 6. Отдаем результат
    context_data = {
        'page_title': 'Главная Галерея',
        # 'assets': assets, <-- ЭТУ СТРОКУ УДАЛИТЬ!
        'page_obj': page_obj,  # <-- ВМЕСТО НЕЁ ЭТУ
    }


    return render(request, 'gallery/index.html', context_data)

def about (request):
    return render(request, 'gallery/about.html')


def upload(request):
    if request.method =='POST':
        form = AssetForm(request.POST, request.FILES)

        if form.is_valid():
            new_asset = form.save(commit=False)
            image_data = request.POST.get('image_data')

            if image_data:
                try:
                    format_part, imgstr = image_data.split(';base64,')
                    ext = format_part.split('/')[-1]
                    data = base64.b64decode(imgstr)

                    safe_title = (new_asset.title or "asset").strip().replace(" ", "_")
                    file_name = f"{safe_title}_thumb.{ext}"

                    new_asset.image.save(file_name, ContentFile(data), save=False)
                except Exception:
                    messages.warning(request, 'Превью не удалось создать, модель сохранена без превью.')

            new_asset.save()
            messages.success(request, f'Модель "{new_asset.title}" успешно загружена!')
            return redirect('home')

    else:
        form = AssetForm()

    return render(request, 'gallery/upload.html',{'form': form})
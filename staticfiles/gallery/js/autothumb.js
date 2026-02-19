import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const fileInput = document.querySelector('input[type="file"]');
const previewContainer = document.getElementById('preview-container');
const hiddenInput = document.getElementById('id_image_data');
const submitBtn = document.getElementById('submit-btn');

function disposeObject3D(root) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.geometry) obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach(m => m && m.dispose && m.dispose());
      else if (mat && mat.dispose) mat.dispose();
    }
  });
}

if (fileInput) {
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    generateThumbnail(url);
  });
}

async function generateThumbnail(modelUrl) {
  previewContainer.innerHTML = '<span class="preview-placeholder">Генерация...</span>';
  submitBtn.disabled = true;

  const viewW = Math.max(previewContainer.clientWidth, 350);
  const viewH = Math.max(previewContainer.clientHeight, 300);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5e0000);

  const camera = new THREE.PerspectiveCamera(45, viewW / viewH, 0.1, 100);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
  });

  renderer.setPixelRatio(dpr);
  renderer.setSize(viewW, viewH, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // свет
  const ambient = new THREE.AmbientLight(0xffffff, 0.9);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
  keyLight.position.set(5, 10, 7);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  const loader = new GLTFLoader();

  try {
    const gltf = await new Promise((resolve, reject) => {
      loader.load(modelUrl, resolve, undefined, reject);
    });

    const model = gltf.scene;

    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);

    model.position.sub(center);

    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(maxDim * 3, maxDim * 3),
      new THREE.ShadowMaterial({ opacity: 0.25 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -(size.y / 2);
    ground.receiveShadow = true;
    scene.add(ground);

    scene.add(model);

    const fov = (camera.fov * Math.PI) / 180;
    let cameraZ = Math.abs((maxDim / 2) / Math.tan(fov / 2)) * 1.0;

    camera.position.set(cameraZ * 0.35, cameraZ * 0.25, cameraZ);
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);

    const dataURL = renderer.domElement.toDataURL('image/png');
    hiddenInput.value = dataURL;

    // показываем IMG вместо canvas, чтобы можно было полностью освободить WebGL
    previewContainer.innerHTML = '';
    const img = document.createElement('img');
    img.src = dataURL;
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.display = 'block';
    img.style.objectFit = 'cover';
    previewContainer.appendChild(img);

    submitBtn.disabled = false;
    submitBtn.innerText = 'Загрузить в базу';

    // dispose ресурсов сцены
    scene.remove(model);
    disposeObject3D(model);
    ground.geometry.dispose();
    ground.material.dispose();

  } catch (err) {
    console.error(err);
    previewContainer.textContent = 'Ошибка генерации превью';
  } finally {
    try { renderer.dispose(); } catch {}
    URL.revokeObjectURL(modelUrl);
  }
}

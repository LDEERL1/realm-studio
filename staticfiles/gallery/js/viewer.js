// gallery/static/gallery/js/viewer.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let activeViewer = null;

export function getActiveViewer() {
  return activeViewer;
}

export function disposeActiveViewer() {
  if (activeViewer && typeof activeViewer.dispose === 'function') {
    activeViewer.dispose();
  }
  activeViewer = null;
}

export async function loadModel(containerId, modelUrl) {
  const container = document.getElementById(containerId);
  if (!container) {
    console.error('Контейнер не найден:', containerId);
    return;
  }
  if (!modelUrl) {
    console.error('modelUrl пустой:', containerId);
    return;
  }

  // если в контейнере остался canvas - уберём
  const oldCanvas = container.querySelector('canvas');
  if (oldCanvas) oldCanvas.remove();

  const getRect = () => container.getBoundingClientRect();
  const rect0 = getRect();
  const width0 = Math.max(1, Math.floor(rect0.width));
  const height0 = Math.max(1, Math.floor(rect0.height));

  // --- СЦЕНА ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5e0000); // как в превью

  // --- КАМЕРА ---
  const camera = new THREE.PerspectiveCamera(45, width0 / height0, 0.1, 1000);

  // --- РЕНДЕРЕР ---
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: false
  });

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width0, height0, false);

  // ВАЖНО для корректных материалов (PBR)
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05; // умеренно, чтобы не было "кино-жара"

  // тени
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // вставляем canvas
  renderer.domElement.style.position = 'absolute';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  // --- КОНТРОЛЫ ---
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.minDistance = 0.1;
  controls.maxDistance = 50;

  // --- ОКРУЖЕНИЕ  ---

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  renderer.toneMappingExposure = 0.3;
  pmrem.dispose();

  const ambient = new THREE.AmbientLight(0xffffff, 0.55);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
  keyLight.position.set(5, 10, 7);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  // --- ЛОАДЕР UI ---
  const loaderDiv = document.createElement('div');
  loaderDiv.className = 'loader-overlay';
  loaderDiv.innerHTML = `
    <div class="loader-text">Загрузка</div>
    <div class="progress-bar">
      <div class="progress-fill"></div>
    </div>
  `;
  container.appendChild(loaderDiv);
  const progressFill = loaderDiv.querySelector('.progress-fill');

  const gltfLoader = new GLTFLoader();

  let model = null;
  let ground = null;
  let rafId = null;
  let disposed = false;

  const onResize = () => {
    if (disposed) return;
    const r = getRect();
    const w = Math.floor(r.width);
    const h = Math.floor(r.height);
    if (!w || !h) return;

    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  window.addEventListener('resize', onResize);

  function disposeObject3D(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (!obj) return;

      if (obj.geometry) obj.geometry.dispose();

      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          for (const key of Object.keys(m)) {
            const v = m[key];
            if (v && v.isTexture) v.dispose();
          }
          m.dispose?.();
        }
      }
    });
  }

  function fitCameraToObject(camera, object, offset = 1.0) {
    object.updateWorldMatrix(true, true);
    const bb = new THREE.Box3().setFromObject(object);
    const center = bb.getCenter(new THREE.Vector3());
    const size = bb.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);

    object.position.x -= center.x;
    object.position.z -= center.z;

    object.updateWorldMatrix(true, true);
    const bb2 = new THREE.Box3().setFromObject(object);
    object.position.y -= bb2.min.y;

    const fov = camera.fov * (Math.PI / 180);
    let cameraZ = Math.abs((maxDim / 2) / Math.tan(fov / 2));
    cameraZ *= offset;

    const targetY = size.y * 0.5;

    camera.position.set(0, targetY, cameraZ);
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();

    return { targetY, maxDim };
  }

  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }

  gltfLoader.load(
    modelUrl,
    (gltf) => {
      if (disposed) return;

      model = gltf.scene;

      model.traverse((obj) => {
        if (obj && obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      const { targetY, maxDim } = fitCameraToObject(camera, model, 1.0);

      controls.target.set(0, targetY, 0);
      controls.update();

      ground = new THREE.Mesh(
        new THREE.PlaneGeometry(maxDim * 3, maxDim * 3),
        new THREE.ShadowMaterial({ opacity: 0.25 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = 0;
      ground.receiveShadow = true;

      scene.add(ground);
      scene.add(model);

      loaderDiv.style.opacity = '0';
      setTimeout(() => loaderDiv.remove(), 250);

      animate();
    },
    (xhr) => {
      if (!progressFill) return;
      if (xhr.total > 0) {
        const percent = (xhr.loaded / xhr.total) * 100;
        progressFill.style.width = `${percent}%`;
      }
    },
    (error) => {
      console.error('Ошибка загрузки:', error);
      if (loaderDiv) {
        loaderDiv.innerHTML =
          `<div class="error-msg">❌ Ошибка загрузки<br><small>Проверь файл</small></div>`;
      }
    }
  );

  const handle = {
    containerId,
    dispose() {
      if (disposed) return;
      disposed = true;

      window.removeEventListener('resize', onResize);
      if (rafId) cancelAnimationFrame(rafId);

      try { controls.dispose(); } catch {}
      try { disposeObject3D(model); } catch {}

      try {
        if (ground) {
          if (ground.geometry) ground.geometry.dispose();
          if (ground.material) ground.material.dispose?.();
        }
      } catch {}

      // освобождаем environment texture
      try {
        if (scene.environment) scene.environment.dispose?.();
      } catch {}

      try { renderer.dispose(); } catch {}

      try {
        const c = document.getElementById(containerId);
        if (c) {
          const canv = c.querySelector('canvas');
          if (canv) canv.remove();
          const loader = c.querySelector('.loader-overlay');
          if (loader) loader.remove();
        }
      } catch {}
    }
  };

  activeViewer = handle;
  return handle;
}

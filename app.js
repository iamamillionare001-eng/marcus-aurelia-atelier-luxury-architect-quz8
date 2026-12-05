(function () {
  'use strict';

  // ============================================
  // UTILITIES & HELPERS
  // ============================================
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const map = (v, i1, i2, o1, o2) => o1 + (v - i1) * (o2 - o1) / (i2 - i1);

  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = () => window.innerWidth < 768;

  // ============================================
  // WEB AUDIO CHIMES
  // ============================================
  const AudioEngine = (() => {
    let ctx = null;
    const unlocked = { current: false };

    function init() {
      if (ctx) return ctx;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      return ctx;
    }

    function unlock() {
      if (unlocked.current) return;
      const c = init();
      if (c.state === 'suspended') c.resume();
      unlocked.current = true;
    }

    function playChime(freq = 880, duration = 0.12, type = 'sine', gainVal = 0.04) {
      if (!unlocked.current) return;
      const c = init();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(gainVal, c.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
      osc.connect(gain).connect(c.destination);
      osc.start(c.currentTime);
      osc.stop(c.currentTime + duration + 0.02);
    }

    function hover() { playChime(1320, 0.08, 'sine', 0.03); }
    function click() { playChime(660, 0.15, 'triangle', 0.05); }

    return { init, unlock, hover, click };
  })();

  // Bind audio unlock to first user gesture
  ['pointerdown', 'keydown', 'click'].forEach(evt => {
    window.addEventListener(evt, AudioEngine.unlock, { once: true, passive: true });
  });

  // ============================================
  // THREE.JS SCENE
  // ============================================
  const SceneManager = (() => {
    let scene, camera, renderer, composer;
    let pavilion, dustParticles, rimLight, keyLight, fillLight, ambientLight;
    let currentLighting = 'golden';
    let targetRotation = { x: 0, y: 0 };
    let currentRotation = { x: 0, y: 0 };
    let targetZoom = 1;
    let currentZoom = 1;
    let mouse = { x: 0, y: 0 };
    let scrollProgress = 0;
    let animationId = null;
    const container = $('#scene');
    const reducedMotion = prefersReducedMotion();

    // Lighting presets
    const lightingPresets = {
      golden: {
        rim: { color: 0xffb86b, intensity: 1.8, position: [8, 6, -4] },
        key: { color: 0xffd4a3, intensity: 1.2, position: [-6, 8, 6] },
        fill: { color: 0xfff0e0, intensity: 0.4, position: [4, 2, -8] },
        ambient: { color: 0x2a1f12, intensity: 0.6 },
        bg: 0x0d0a08,
        fog: { color: 0x1a140c, near: 10, far: 40 }
      },
      twilight: {
        rim: { color: 0x6b8cff, intensity: 1.5, position: [-8, 4, 6] },
        key: { color: 0x9bb4ff, intensity: 1.0, position: [6, 7, -6] },
        fill: { color: 0xc8d4ff, intensity: 0.3, position: [-4, 2, 8] },
        ambient: { color: 0x12182a, intensity: 0.5 },
        bg: 0x080a14,
        fog: { color: 0x0f1428, near: 8, far: 35 }
      },
      studio: {
        rim: { color: 0xfff5e6, intensity: 1.0, position: [0, 10, 0] },
        key: { color: 0xfffff0, intensity: 2.0, position: [8, 10, 8] },
        fill: { color: 0xf0f0f0, intensity: 0.8, position: [-8, 5, -8] },
        ambient: { color: 0x3a3a3a, intensity: 0.8 },
        bg: 0x1a1a1a,
        fog: { color: 0x222222, near: 15, far: 50 }
      }
    };

    function initThree() {
      if (!container || !window.THREE) return false;

      // Scene
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0d0a08);
      scene.fog = new THREE.Fog(0x1a140c, 10, 40);

      // Camera
      const aspect = container.clientWidth / container.clientHeight;
      camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 100);
      camera.position.set(0, 2.5, 8);

      // Renderer
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);

      // Build scene
      createPavilion();
      createDustParticles();
      createLights();
      applyLightingPreset('golden');

      // Events
      window.addEventListener('resize', onResize, { passive: true });
      container.addEventListener('mousemove', onMouseMove, { passive: true });
      container.addEventListener('touchmove', onTouchMove, { passive: true });

      // Start render loop
      animate();
      return true;
    }

    function createPavilion() {
      pavilion = new THREE.Group();

      // Materials
      const concreteMat = new THREE.MeshStandardMaterial({
        color: 0x7a7a7a,
        roughness: 0.85,
        metalness: 0.05,
        flatShading: true
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xc9a84c,
        roughness: 0.35,
        metalness: 0.85,
        flatShading: true
      });
      const darkConcreteMat = new THREE.MeshStandardMaterial({
        color: 0x5a5a5a,
        roughness: 0.9,
        metalness: 0.02,
        flatShading: true
      });

      // Base platform
      const baseGeo = new THREE.BoxGeometry(6, 0.3, 6);
      const base = new THREE.Mesh(baseGeo, darkConcreteMat);
      base.position.y = -0.15;
      base.receiveShadow = true;
      pavilion.add(base);

      // Main brutalist volume
      const mainGeo = new THREE.BoxGeometry(4, 4.5, 4);
      const main = new THREE.Mesh(mainGeo, concreteMat);
      main.position.y = 2.25;
      main.castShadow = true;
      main.receiveShadow = true;
      pavilion.add(main);

      // Cutout windows - subtractive approach using multiple boxes
      const windowPositions = [
        // Front face windows
        { x: -1.2, y: 2.25, z: 2.01, w: 0.8, h: 1.5 },
        { x: 1.2, y: 2.25, z: 2.01, w: 0.8, h: 1.5 },
        { x: 0, y: 3.8, z: 2.01, w: 1.5, h: 0.7 },
        // Back face
        { x: -1.2, y: 2.25, z: -2.01, w: 0.8, h: 1.5 },
        { x: 1.2, y: 2.25, z: -2.01, w: 0.8, h: 1.5 },
        { x: 0, y: 3.8, z: -2.01, w: 1.5, h: 0.7 },
        // Left face
        { x: -2.01, y: 2.25, z: -1.2, w: 0.8, h: 1.5 },
        { x: -2.01, y: 2.25, z: 1.2, w: 0.8, h: 1.5 },
        // Right face
        { x: 2.01, y: 2.25, z: -1.2, w: 0.8, h: 1.5 },
        { x: 2.01, y: 2.25, z: 1.2, w: 0.8, h: 1.5 },
      ];

      windowPositions.forEach(wp => {
        const winGeo = new THREE.BoxGeometry(wp.w, wp.h, 0.1);
        const win = new THREE.Mesh(winGeo, new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.DoubleSide }));
        win.position.set(wp.x, wp.y, wp.z);
        pavilion.add(win);
      });

      // Brass accent bands
      const bandGeo = new THREE.BoxGeometry(4.2, 0.15, 4.2);
      const bandPositions = [0.15, 2.1, 4.05];
      bandPositions.forEach(y => {
        const band = new THREE.Mesh(bandGeo, brassMat);
        band.position.y = y;
        band.castShadow = true;
        pavilion.add(band);
      });

      // Brass corner pilasters
      const pilasterGeo = new THREE.BoxGeometry(0.2, 4.5, 0.2);
      const corners = [
        [-2.1, 2.25, -2.1], [2.1, 2.25, -2.1],
        [-2.1, 2.25, 2.1], [2.1, 2.25, 2.1]
      ];
      corners.forEach(pos => {
        const pil = new THREE.Mesh(pilasterGeo, brassMat);
        pil.position.set(...pos);
        pil.castShadow = true;
        pavilion.add(pil);
      });

      // Roof canopy
      const roofGeo = new THREE.BoxGeometry(5.2, 0.25, 5.2);
      const roof = new THREE.Mesh(roofGeo, brassMat);
      roof.position.y = 4.625;
      roof.castShadow = true;
      pavilion.add(roof);

      // Floating brass elements
      for (let i = 0; i < 8; i++) {
        const geo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
        const mesh = new THREE.Mesh(geo, brassMat);
        const angle = (i / 8) * Math.PI * 2;
        const radius = 3.2;
        mesh.position.set(
          Math.cos(angle) * radius,
          2.25 + Math.sin(i * 1.7) * 1.2,
          Math.sin(angle) * radius
        );
        mesh.rotation.set(Math.random(), Math.random(), Math.random());
        mesh.castShadow = true;
        mesh.userData = { baseY: mesh.position.y, offset: Math.random() * Math.PI * 2, speed: 0.3 + Math.random() * 0.4 };
        pavilion.add(mesh);
      }

      scene.add(pavilion);
    }

    function createDustParticles() {
      const count = reducedMotion ? 150 : 400;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const alphas = new Float32Array(count);
      const speeds = new Float32Array(count);
      const orbits = new Float32Array(count * 3);

      for (let i = 0; i < count; i++) {
        const radius = 2 + Math.random() * 6;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) + 2;
        positions[i * 3 + 2] = radius * Math.cos(phi);
        sizes[i] = 0.01 + Math.random() * 0.03;
        alphas[i] = 0.1 + Math.random() * 0.4;
        speeds[i] = 0.05 + Math.random() * 0.15;
        orbits[i * 3] = radius;
        orbits[i * 3 + 1] = theta;
        orbits[i * 3 + 2] = phi;
      }

      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
      geo.setAttribute('speed', new THREE.BufferAttribute(speeds, 1));
      geo.setAttribute('orbit', new THREE.BufferAttribute(orbits, 3));

      const mat = new THREE.PointsMaterial({
        color: 0xffd4a3,
        size: 0.05,
        transparent: true,
        opacity: 0.6,
        vertexColors: false,
        sizeAttenuation: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });

      dustParticles = new THREE.Points(geo, mat);
      scene.add(dustParticles);
    }

    function createLights() {
      // Rim light (directional)
      rimLight = new THREE.DirectionalLight(0xffb86b, 1.8);
      rimLight.position.set(8, 6, -4);
      rimLight.castShadow = true;
      rimLight.shadow.mapSize.width = 2048;
      rimLight.shadow.mapSize.height = 2048;
      rimLight.shadow.camera.near = 0.5;
      rimLight.shadow.camera.far = 30;
      rimLight.shadow.camera.left = -8;
      rimLight.shadow.camera.right = 8;
      rimLight.shadow.camera.top = 8;
      rimLight.shadow.camera.bottom = -8;
      rimLight.shadow.bias = -0.0005;
      scene.add(rimLight);

      // Key light
      keyLight = new THREE.DirectionalLight(0xffd4a3, 1.2);
      keyLight.position.set(-6, 8, 6);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      scene.add(keyLight);

      // Fill light
      fillLight = new THREE.DirectionalLight(0xfff0e0, 0.4);
      fillLight.position.set(4, 2, -8);
      scene.add(fillLight);

      // Ambient
      ambientLight = new THREE.AmbientLight(0x2a1f12, 0.6);
      scene.add(ambientLight);
    }

    function applyLightingPreset(presetName) {
      const preset = lightingPresets[presetName];
      if (!preset) return;

      currentLighting = presetName;

      // Animate light transitions
      animateLight(rimLight, preset.rim);
      animateLight(keyLight, preset.key);
      animateLight(fillLight, preset.fill);
      animateLight(ambientLight, preset.ambient);

      // Scene background & fog
      scene.background = new THREE.Color(preset.bg);
      scene.fog.color.set(preset.fog.color);
      scene.fog.near = preset.fog.near;
      scene.fog.far = preset.fog.far;

      // Update UI
      $$('.light-btn').forEach(btn => {
        const active = btn.dataset.light === presetName;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active);
      });
    }

    function animateLight(light, target) {
      if (!light) return;
      const duration = 1.2;
      const startTime = performance.now() / 1000;
      const startColor = light.color.clone();
      const startIntensity = light.intensity;
      const startPos = light.position.clone();
      const targetColor = new THREE.Color(target.color);
      const targetPos = new THREE.Vector3(...target.position);

      function update() {
        const elapsed = performance.now() / 1000 - startTime;
        const t = clamp(elapsed / duration, 0, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        light.color.lerpColors(startColor, targetColor, eased);
        light.intensity = lerp(startIntensity, target.intensity, eased);
        light.position.lerpVectors(startPos, targetPos, eased);
        if (t < 1) requestAnimationFrame(update);
      }
      update();
    }

    function onResize() {
      if (!camera || !renderer || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    function onMouseMove(e) {
      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function onTouchMove(e) {
      if (e.touches.length > 0) {
        const rect = container.getBoundingClientRect();
        mouse.x = ((e.touches[0].clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.touches[0].clientY - rect.top) / rect.height) * 2 + 1;
      }
    }

    function setScrollProgress(progress) {
      scrollProgress = clamp(progress, 0, 1);
      // Map scroll to rotation and zoom
      targetRotation.y = scrollProgress * Math.PI * 0.6; // ~108 degrees
      targetRotation.x = Math.sin(scrollProgress * Math.PI) * 0.15;
      targetZoom = 1 + scrollProgress * 0.35;
    }

    function animate() {
      animationId = requestAnimationFrame(animate);

      if (reducedMotion) {
        // Minimal animation for reduced motion
        if (pavilion) pavilion.rotation.y += 0.0005;
        if (dustParticles) dustParticles.rotation.y += 0.0002;
      } else {
        // Smooth rotation interpolation
        currentRotation.x = lerp(currentRotation.x, targetRotation.x, 0.05);
        currentRotation.y = lerp(currentRotation.y, targetRotation.y, 0.05);
        if (pavilion) {
          pavilion.rotation.x = currentRotation.x;
          pavilion.rotation.y = currentRotation.y;
        }

        // Camera parallax from mouse
        camera.position.x = lerp(camera.position.x, mouse.x * 0.8, 0.03);
        camera.position.y = lerp(camera.position.y, 2.5 - mouse.y * 0.6, 0.03);

        // Zoom interpolation
        currentZoom = lerp(currentZoom, targetZoom, 0.04);
        camera.position.z = lerp(camera.position.z, 8 * currentZoom, 0.04);
        camera.lookAt(0, 2, 0);

        // Dust particle animation
        if (dustParticles) {
          dustParticles.rotation.y += 0.00015;
          const positions = dustParticles.geometry.attributes.position.array;
          const orbits = dustParticles.geometry.attributes.orbit.array;
          const speeds = dustParticles.geometry.attributes.speed.array;
          const time = performance.now() * 0.001;

          for (let i = 0; i < positions.length / 3; i++) {
            const r = orbits[i * 3];
            const theta = orbits[i * 3 + 1] + time * speeds[i];
            const phi = orbits[i * 3 + 2] + time * speeds[i] * 0.3;
            positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) + 2 + Math.sin(time * 0.5 + i) * 0.15;
            positions[i * 3 + 2] = r * Math.cos(phi);
          }
          dustParticles.geometry.attributes.position.needsUpdate = true;
        }

        // Floating brass elements
        if (pavilion) {
          const time = performance.now() * 0.001;
          pavilion.children.forEach(child => {
            if (child.userData.baseY !== undefined) {
              child.position.y = child.userData.baseY + Math.sin(time * child.userData.speed + child.userData.offset) * 0.15;
              child.rotation.y += 0.002 * child.userData.speed;
            }
          });
        }
      }

      renderer.render(scene, camera);
    }

    function setLighting(preset) {
      applyLightingPreset(preset);
    }

    function destroy() {
      if (animationId) cancelAnimationFrame(animationId);
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      if (scene) {
        scene.traverse(obj => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
            else obj.material.dispose();
          }
        });
      }
    }

    return { init: initThree, setLighting, setScrollProgress, destroy };
  })();

  // ============================================
  // NAVIGATION
  // ============================================
  const Navigation = (() => {
    const nav = $('.nav');
    const toggle = $('.nav-toggle');
    const menu = $('#nav-menu');
    const links = $$('.nav-link');
    let lastScroll = 0;

    function init() {
      if (!nav || !toggle || !menu) return;

      toggle.addEventListener('click', toggleMenu);
      links.forEach(link => link.addEventListener('click', handleNavClick));
      window.addEventListener('scroll', onScroll, { passive: true });
      document.addEventListener('click', closeOnOutsideClick);
      document.addEventListener('keydown', onKeydown);
    }

    function toggleMenu() {
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', !expanded);
      menu.hidden = expanded;
      if (!expanded) {
        menu.querySelector('.nav-link')?.focus();
      }
      AudioEngine.click();
    }

    function handleNavClick(e) {
      const href = this.getAttribute('href');
      if (href && href.startsWith('#')) {
        e.preventDefault();
        const target = $(href);
        if (target) {
          target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
          target.focus({ preventScroll: true });
        }
        closeMenu();
        AudioEngine.click();
      }
    }

    function closeMenu() {
      toggle.setAttribute('aria-expanded', 'false');
      menu.hidden = true;
    }

    function closeOnOutsideClick(e) {
      if (!nav.contains(e.target)) closeMenu();
    }

    function onKeydown(e) {
      if (e.key === 'Escape') closeMenu();
    }

    function onScroll() {
      const scrollY = window.scrollY;
      if (scrollY > 20) nav.classList.add('scrolled');
      else nav.classList.remove('scrolled');
      lastScroll = scrollY;
    }

    return { init };
  })();

  // ============================================
  // LIGHTING CONTROLS
  // ============================================
  const LightingControls = (() => {
    const buttons = $$('.light-btn');

    function init() {
      buttons.forEach(btn => {
        btn.addEventListener('click', () => {
          SceneManager.setLighting(btn.dataset.light);
          AudioEngine.click();
        });
        btn.addEventListener('mouseenter', AudioEngine.hover);
      });
    }
    return { init };
  })();

  // ============================================
  // SCROLL REVEALS
  // ============================================
  const ScrollReveal = (() => {
    const observerOptions = {
      root: null,
      rootMargin: '0px 0px -10% 0px',
      threshold: 0.1
    };

    function init() {
      if (prefersReducedMotion()) {
        $$('.reveal, .section-header, .project-card, .service-card').forEach(el => el.classList.add('visible'));
        return;
      }

      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      }, observerOptions);

      $$('.section-header, .project-card, .service-card').forEach((el, i) => {
        el.classList.add('reveal');
        el.style.transitionDelay = `${Math.min(i * 80, 400)}ms`;
        observer.observe(el);
      });
    }
    return { init };
  })();

  // ============================================
  // PROJECT CARDS - 3D TILT & MODAL
  // ============================================
  const ProjectCards = (() => {
    const cards = $$('.project-card');
    const modal = null; // Will create dynamically
    let activeCard = null;

    const projectData = {
      valletta: {
        title: 'Valletta Maritime Pavilion',
        location: 'Valletta, Malta',
        category: 'Cultural Pavilion',
        year: '2024',
        area: '2,400 m²',
        scope: 'Visualization, Spatial Strategy',
        description: 'A brutalist limestone pavilion floating above the Grand Harbour, where Mediterranean light sculpts raw concrete into poetry. The design responds to the historic fortifications while establishing a new civic landmark. Brass thresholds mark transitions between exhibition spaces, their warm glow intensifying at golden hour.',
        images: ['hero-valletta-1', 'hero-valletta-2', 'hero-valletta-3']
      },
      kyoto: {
        title: 'Kyoto Machiya Restoration',
        location: 'Gion, Kyoto',
        category: 'Residential',
        year: '2023',
        area: '380 m²',
        scope: 'Spatial Design, Visualization',
        description: 'Centuries-old timber townhouse reimagined with brass interventions that honor wabi-sabi while introducing contemporary luxury. Custom brass joinery traces the original post-and-beam structure, creating a dialogue between epochs. The garden courtyard becomes a light well, clad in dichroic glass that shifts with the sun.',
        images: ['hero-kyoto-1', 'hero-kyoto-2']
      },
      dubai: {
        title: 'DIFC Gallery Tower',
        location: 'Dubai, UAE',
        category: 'Commercial',
        year: '2024',
        area: '18,500 m²',
        scope: 'Visualization, Facade Strategy',
        description: 'Vertical gallery tower clad in dichroic glass and brass fins, transforming desert light into a kinetic facade throughout the day. The brass fin system responds to solar angles, creating a living shadow play across interior gallery walls. At night, the tower becomes a lantern for the financial district.',
        images: ['hero-dubai-1', 'hero-dubai-2', 'hero-dubai-3']
      },
      copenhagen: {
        title: 'Nordhavn Waterfront Plaza',
        location: 'Copenhagen, Denmark',
        category: 'Public Realm',
        year: '2023',
        area: '12,000 m²',
        scope: 'Spatial Design, Masterplan',
        description: 'Industrial harbor transformed into a sequence of concrete rooms framed by brass thresholds, choreographing wind and water. The masterplan creates a series of outdoor "rooms" defined by cast-concrete walls and brass portals, each framing a specific view of the Øresund.',
        images: ['hero-cph-1', 'hero-cph-2']
      },
      mexico: {
        title: 'Oaxaca Clay Resort',
        location: 'Oaxaca, Mexico',
        category: 'Hospitality',
        year: '2022',
        area: '8,200 m²',
        scope: 'Visualization, Brand Identity',
        description: 'Low-slung villas of rammed earth and volcanic stone, where brass lanterns trace ancient pathways through agave fields. Each villa opens to a private courtyard with a volcanic stone pool. The brass lanterns are cast from local molds, their patina deepening with the seasons.',
        images: ['hero-oaxaca-1', 'hero-oaxaca-2']
      },
      seoul: {
        title: 'Seoul Hanok Library',
        location: 'Seoul, South Korea',
        category: 'Cultural',
        year: '2024',
        area: '1,650 m²',
        scope: 'Spatial Design, Visualization',
        description: 'Contemporary library inserted within a Joseon-era courtyard house, where brass bookshelves become structural ribs of light. The shelves are CNC-milled brass profiles with integrated LED, glowing softly at dusk. The courtyard features a reflecting pool with brass stepping stones.',
        images: ['hero-seoul-1', 'hero-seoul-2', 'hero-seoul-3']
      }
    };

    function init() {
      cards.forEach(card => {
        const tiltEl = card.querySelector('[data-tilt]');
        if (tiltEl) initTilt(card, tiltEl);
        card.addEventListener('click', openModal);
        card.addEventListener('mouseenter', AudioEngine.hover);
      });
    }

    function initTilt(card, tiltEl) {
      if (prefersReducedMotion()) return;

      let rafId = null;
      let targetX = 0, targetY = 0;
      let currentX = 0, currentY = 0;

      function onMouseMove(e) {
        const rect = card.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        targetX = (e.clientY - cy) / (rect.height / 2) * -8;
        targetY = (e.clientX - cx) / (rect.width / 2) * 8;
        if (!rafId) rafId = requestAnimationFrame(animateTilt);
      }

      function onMouseLeave() {
        targetX = 0;
        targetY = 0;
        if (!rafId) rafId = requestAnimationFrame(animateTilt);
      }

      function animateTilt() {
        currentX = lerp(currentX, targetX, 0.15);
        currentY = lerp(currentY, targetY, 0.15);
        tiltEl.style.transform = `perspective(1000px) rotateX(${currentX.toFixed(2)}deg) rotateY(${currentY.toFixed(2)}deg) scale3d(1.02, 1.02, 1.02)`;
        if (Math.abs(currentX - targetX) > 0.01 || Math.abs(currentY - targetY) > 0.01) {
          rafId = requestAnimationFrame(animateTilt);
        } else {
          rafId = null;
        }
      }

      card.addEventListener('mousemove', onMouseMove);
      card.addEventListener('mouseleave', onMouseLeave);
    }

    function openModal(e) {
      if (e.target.closest('a, button')) return;
      const card = this.closest('.project-card');
      if (!card) return;
      const projectId = card.dataset.project;
      const data = projectData[projectId];
      if (!data) return;

      activeCard = card;
      createModal(data);
      AudioEngine.click();
      document.body.style.overflow = 'hidden';
    }

    function createModal(data) {
      // Remove existing
      const existing = $('.project-modal');
      if (existing) existing.remove();

      const modal = document.createElement('div');
      modal.className = 'project-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'modal-title');
      modal.innerHTML = `
        <div class="modal-backdrop" data-close></div>
        <div class="modal-content glassmorphic">
          <button class="modal-close" data-close aria-label="Close project details">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
          <div class="modal-header">
            <span class="modal-category">${data.category}</span>
            <h2 id="modal-title" class="modal-title">${data.title}</h2>
            <p class="modal-location">${data.location}</p>
          </div>
          <div class="modal-body">
            <div class="modal-meta">
              <div class="meta-item"><span class="meta-label">Year</span><span class="meta-value">${data.year}</span></div>
              <div class="meta-item"><span class="meta-label">Area</span><span class="meta-value">${data.area}</span></div>
              <div class="meta-item"><span class="meta-label">Scope</span><span class="meta-value">${data.scope}</span></div>
            </div>
            <p class="modal-description">${data.description}</p>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      requestAnimationFrame(() => modal.classList.add('visible'));

      modal.querySelectorAll('[data-close]').forEach(el => {
        el.addEventListener('click', closeModal);
      });
      document.addEventListener('keydown', onModalKeydown);
    }

    function closeModal() {
      const modal = $('.project-modal');
      if (!modal) return;
      modal.classList.remove('visible');
      setTimeout(() => {
        modal.remove();
        document.body.style.overflow = '';
        document.removeEventListener('keydown', onModalKeydown);
        if (activeCard) activeCard.focus();
        activeCard = null;
      }, 300);
    }

    function onModalKeydown(e) {
      if (e.key === 'Escape') closeModal();
      if (e.key === 'Tab') trapFocus(e);
    }

    function trapFocus(e) {
      const modal = $('.project-modal');
      if (!modal) return;
      const focusable = modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }

    return { init };
  })();

  // ============================================
  // SCROLL-DRIVEN 3D
  // ============================================
  const Scroll3D = (() => {
    let ticking = false;

    function init() {
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    function onScroll() {
      if (!ticking) {
        requestAnimationFrame(update);
        ticking = true;
      }
    }

    function update() {
      const hero = $('#hero');
      if (!hero) { ticking = false; return; }

      const heroHeight = hero.offsetHeight;
      const scrollY = window.scrollY;
      const progress = clamp(scrollY / (heroHeight * 0.8), 0, 1);

      SceneManager.setScrollProgress(progress);
      ticking = false;
    }

    return { init };
  })();

  // ============================================
  // CONTACT FORM VALIDATION
  // ============================================
  const ContactForm = (() => {
    const form = $('#contact-form');
    if (!form) return { init: () => {} };

    const fields = {
      name: { el: $('#name'), validate: v => v.trim().length >= 2, msg: 'Please enter your name (min 2 characters)' },
      email: { el: $('#email'), validate: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), msg: 'Please enter a valid email address' },
      project: { el: $('#project-type'), validate: v => v !== '', msg: 'Please select a project type' },
      message: { el: $('#message'), validate: v => v.trim().length >= 20, msg: 'Please describe your project (min 20 characters)' }
    };

    function init() {
      Object.values(fields).forEach(f => {
        if (f.el) {
          f.el.addEventListener('blur', () => validateField(f));
          f.el.addEventListener('input', () => clearError(f));
        }
      });
      form.addEventListener('submit', handleSubmit);
    }

    function validateField(field) {
      const { el, validate, msg } = field;
      if (!el) return true;
      const valid = validate(el.value);
      toggleError(el, valid ? '' : msg);
      return valid;
    }

    function clearError(field) {
      if (!field.el) return;
      toggleError(field.el, '');
    }

    function toggleError(input, message) {
      const formGroup = input.closest('.form-group');
      if (!formGroup) return;
      let errorEl = formGroup.querySelector('.field-error');
      if (message) {
        if (!errorEl) {
          errorEl = document.createElement('span');
          errorEl.className = 'field-error';
          formGroup.appendChild(errorEl);
        }
        errorEl.textContent = message;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', errorEl.id || 'error-' + input.id);
      } else {
        if (errorEl) errorEl.remove();
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }

    function handleSubmit(e) {
      e.preventDefault();
      let allValid = true;
      Object.values(fields).forEach(f => { if (!validateField(f)) allValid = false; });

      if (allValid) {
        // Simulate submission
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.textContent;
        submitBtn.textContent = 'Sending...';
        submitBtn.disabled = true;
        AudioEngine.click();

        setTimeout(() => {
          submitBtn.textContent = 'Request Sent';
          submitBtn.style.background = 'var(--gold)';
          setTimeout(() => {
            form.reset();
            submitBtn.textContent = originalText;
            submitBtn.disabled = false;
            submitBtn.style.background = '';
          }, 3000);
        }, 1500);
      } else {
        AudioEngine.click();
        const firstInvalid = form.querySelector('[aria-invalid="true"]');
        firstInvalid?.focus();
      }
    }

    return { init };
  })();

  // ============================================
  // CURSOR GLOW
  // ============================================
  const CursorGlow = (() => {
    const glow = $('.cursor-glow');
    if (!glow || prefersReducedMotion() || isMobile()) return { init: () => {} };

    let mouseX = 0, mouseY = 0;
    let currentX = 0, currentY = 0;
    let rafId = null;

    function init() {
      document.addEventListener('mousemove', onMouseMove, { passive: true });
      animate();
    }

    function onMouseMove(e) {
      mouseX = e.clientX;
      mouseY = e.clientY;
    }

    function animate() {
      currentX = lerp(currentX, mouseX, 0.15);
      currentY = lerp(currentY, mouseY, 0.15);
      glow.style.transform = `translate(${currentX}px, ${currentY}px) translate(-50%, -50%)`;
      rafId = requestAnimationFrame(animate);
    }

    return { init };
  })();

  // ============================================
  // INITIALIZATION
  // ============================================
  function init() {
    // Wait for Three.js to load
    function waitForThree() {
      if (window.THREE) {
        SceneManager.init();
        Scroll3D.init();
      } else {
        setTimeout(waitForThree, 50);
      }
    }
    waitForThree();

    Navigation.init();
    LightingControls.init();
    ScrollReveal.init();
    ProjectCards.init();
    ContactForm.init();
    CursorGlow.init();

    // Smooth scroll for anchor links
    document.addEventListener('click', e => {
      const link = e.target.closest('a[href^="#"]');
      if (link) {
        const href = link.getAttribute('href');
        if (href === '#') return;
        const target = $(href);
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
          target.focus({ preventScroll: true });
          AudioEngine.click();
        }
      }
    });

    // Hero CTA buttons sound
    $$('.hero-cta .btn[data-sound]').forEach(btn => {
      btn.addEventListener('click', AudioEngine.click);
      btn.addEventListener('mouseenter', AudioEngine.hover);
    });

    // Service cards sound
    $$('.service-card[data-sound]').forEach(card => {
      card.addEventListener('mouseenter', AudioEngine.hover);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Cleanup on unload
  window.addEventListener('beforeunload', () => {
    SceneManager.destroy();
  });
})();
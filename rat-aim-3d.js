(function attachRatAim3D(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.RatAim3D = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createRatAim3DModule() {
  "use strict";

  // 3D-Schussebene fuer Rat-Aim (three.js): eine transparente WebGL-Canvas
  // liegt ueber der 2D-Szene und rendert die langsam fliegende Kugel mit
  // Leuchtspur, Muendungslicht und Einschlagring. Die Kamera ist so
  // eingerichtet, dass die viewBox-Koordinaten 1:1 auf die Canvas stimmen;
  // die Kugel fliegt mit z-Bogen auf die Kamera zu und landet exakt auf dem
  // 2D-Einschlagpunkt. Ohne THREE oder WebGL wird ein No-op-Stub geliefert.

  const CAMERA_DISTANCE = 900;
  const BULLET_ARC = 70; // z-Bogen Richtung Kamera waehrend des Flugs
  const IMPACT_FADE = 0.6; // Sekunden Einschlagring nach Ankunft

  function createOverlay(options) {
    const { container, svg, RatAim } = options;
    const SCENE = RatAim.SCENE;
    const stub = { enabled: false, render() {}, dispose() {} };

    if (typeof THREE === "undefined" || !container || !svg) {
      return stub;
    }

    let renderer = null;
    try {
      const canvas = document.createElement("canvas");
      canvas.className = "rat-3d-canvas";
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setClearColor(0x000000, 0);
      container.appendChild(canvas);
    } catch (error) {
      return stub;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 2, 1, 5000);
    // Kamera auf die viewBox-Mitte (1000x500 -> 500/250), damit die
    // 3D-Positionen exakt auf den 2D-Koordinaten liegen.
    camera.position.set(500, 250, CAMERA_DISTANCE);
    camera.lookAt(500, 250, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
    keyLight.position.set(300, 600, 800);
    scene.add(keyLight);

    // Kugel mit Leuchtspur.
    const bullet = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 20, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffd27a,
        metalness: 0.85,
        roughness: 0.25,
        emissive: 0x7a5410,
      }),
    );
    bullet.visible = false;
    scene.add(bullet);

    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const trail = new THREE.Line(
      trailGeometry,
      new THREE.LineBasicMaterial({ color: 0xffcc66, transparent: true, opacity: 0.75 }),
    );
    trail.visible = false;
    scene.add(trail);

    // Muendungslicht und Einschlagring.
    const muzzleLight = new THREE.PointLight(0xffaa55, 0, 260);
    scene.add(muzzleLight);

    const impactRing = new THREE.Mesh(
      new THREE.RingGeometry(6, 9, 32),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, side: THREE.DoubleSide }),
    );
    impactRing.visible = false;
    scene.add(impactRing);

    const toWorld = (x, y, z) => new THREE.Vector3(x, 500 - y, z);

    function syncSize() {
      const width = svg.clientWidth || 1000;
      const height = svg.clientHeight || 500;
      const canvas = renderer.domElement;
      // Position bei jedem Frame nachziehen (SVG hat kein offsetLeft/Top).
      const svgRect = svg.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      canvas.style.left = `${svgRect.left - containerRect.left}px`;
      canvas.style.top = `${svgRect.top - containerRect.top}px`;
      if (canvas.width !== width || canvas.height !== height) {
        renderer.setSize(width, height, false);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        // Sichtbare Hoehe so waehlen, dass die viewBox (1000x500) wie beim
        // SVG mit preserveAspectRatio="meet" exakt abgebildet wird.
        const aspect = width / Math.max(1, height);
        const visibleHeight = Math.max(500, 1000 / aspect);
        camera.aspect = aspect;
        camera.fov = (2 * Math.atan(visibleHeight / 2 / CAMERA_DISTANCE) * 180) / Math.PI;
        camera.updateProjectionMatrix();
      }
    }

    // frame: { muzzle: {x,y}, impact: {x,y}, t, flight } aus der 2D-View.
    function render(snapshot, frame) {
      syncSize();
      const latest = snapshot && snapshot.latestShot;
      if (!latest || !frame) {
        bullet.visible = false;
        trail.visible = false;
        impactRing.visible = false;
        muzzleLight.intensity = 0;
        renderer.render(scene, camera);
        return;
      }

      const t = frame.t;
      const flight = frame.flight;
      const muzzle = toWorld(frame.muzzle.x, frame.muzzle.y, 0);
      const impact = toWorld(frame.impact.x, frame.impact.y, 0);

      // Muendungslicht: kurzer Blitz bei der Ausloesung.
      const flash = Math.max(0, 1 - t / 0.15);
      muzzleLight.position.copy(toWorld(frame.muzzle.x, frame.muzzle.y, 40));
      muzzleLight.intensity = flash * 4;

      if (t >= 0 && t <= flight) {
        // Langsamer Flug mit z-Bogen zur Kamera; Landung exakt auf dem Impact.
        const progress = Math.min(1, Math.max(0, t / flight));
        const position = muzzle.clone().lerp(impact, progress);
        position.z = Math.sin(progress * Math.PI) * BULLET_ARC;
        bullet.position.copy(position);
        bullet.visible = true;

        const tailProgress = Math.max(0, progress - 0.06);
        const tail = muzzle.clone().lerp(impact, tailProgress);
        tail.z = Math.sin(tailProgress * Math.PI) * BULLET_ARC;
        const positions = trailGeometry.attributes.position;
        positions.setXYZ(0, tail.x, tail.y, tail.z);
        positions.setXYZ(1, position.x, position.y, position.z);
        positions.needsUpdate = true;
        trail.visible = true;
        impactRing.visible = false;
      } else if (t > flight && t <= flight + IMPACT_FADE) {
        // Einschlagring expandiert und verblasst am treffenden Punkt.
        const since = (t - flight) / IMPACT_FADE;
        bullet.visible = false;
        trail.visible = false;
        impactRing.position.copy(impact);
        impactRing.position.z = 2;
        const scale = 1 + since * 5;
        impactRing.scale.set(scale, scale, 1);
        impactRing.material.opacity = (1 - since) * 0.9;
        impactRing.visible = true;
      } else {
        bullet.visible = false;
        trail.visible = false;
        impactRing.visible = false;
      }

      renderer.render(scene, camera);
    }

    function dispose() {
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    }

    // Debug-Zugriff fuer Verifikation: projizierte Bildschirmposition.
    function debug() {
      const canvas = renderer.domElement;
      const rect = canvas.getBoundingClientRect();
      const project = (vec) => {
        const ndc = vec.clone().project(camera);
        return {
          x: rect.left + ((ndc.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - ndc.y) / 2) * rect.height,
        };
      };
      return {
        bulletVisible: bullet.visible,
        bulletScreen: bullet.visible ? project(bullet.position) : null,
        ringVisible: impactRing.visible,
        ringScreen: impactRing.visible ? project(impactRing.position) : null,
        canvasRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      };
    }

    return { enabled: true, render, dispose, debug };
  }

  return { createOverlay };
});

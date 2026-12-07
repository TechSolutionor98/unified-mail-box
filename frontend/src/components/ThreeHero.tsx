'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Three.js animated hero background for the landing page.
 *
 * Floating 3D envelopes, glowing rings and a particle field in the
 * brand indigo/violet palette, with gentle bobbing and mouse parallax.
 * Sits behind the hero content (absolute, pointer-events none) and
 * fades out towards the bottom of the hero.
 *
 * Performance guards: pixel ratio capped at 1.75, delta-time motion
 * (clamped) so the animation stays smooth at any frame rate with no
 * jumps after a stall, fewer objects on small screens, animation pauses
 * when the tab is hidden or the hero is scrolled out of view, a single
 * static frame when the user prefers reduced motion, and full cleanup
 * (renderer, geometries, materials) on unmount. No react-three-fiber:
 * plain `three` keeps the bundle to one dependency.
 */
export default function ThreeHero() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;

    const isMobile = container.clientWidth < 640;
    const envelopeCount = isMobile ? 4 : 7;
    const particleCount = isMobile ? 120 : 240;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(0, 0, 8);

    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    // One envelope: light body + indigo flap triangle on the front face.
    const makeEnvelope = () => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 1.15, 0.1),
        new THREE.MeshStandardMaterial({ color: 0xe0e7ff, roughness: 0.5, metalness: 0.1 })
      );
      group.add(body);
      const flapShape = new THREE.Shape();
      flapShape.moveTo(-0.85, 0.575);
      flapShape.lineTo(0.85, 0.575);
      flapShape.lineTo(0, -0.1);
      flapShape.closePath();
      const flap = new THREE.Mesh(
        new THREE.ShapeGeometry(flapShape),
        new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.4, metalness: 0.15, side: THREE.DoubleSide })
      );
      flap.position.z = 0.06;
      group.add(flap);
      return group;
    };

    const envelopes: {
      group: THREE.Group;
      baseY: number;
      phase: number;
      rotSpeedX: number;
      rotSpeedY: number;
    }[] = [];
    for (let i = 0; i < envelopeCount; i++) {
      const group = makeEnvelope();
      group.position.set(
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 5,
        (Math.random() - 0.5) * 2.5 - 0.5
      );
      group.rotation.set(
        (Math.random() - 0.5) * 0.9,
        (Math.random() - 0.5) * 0.9,
        (Math.random() - 0.5) * 0.5
      );
      const scale = 0.55 + Math.random() * 0.45;
      group.scale.setScalar(scale);
      scene.add(group);
      envelopes.push({
        group,
        baseY: group.position.y,
        phase: Math.random() * Math.PI * 2,
        rotSpeedX: (Math.random() - 0.5) * 0.15,
        rotSpeedY: (Math.random() - 0.5) * 0.2
      });
    }

    // Glowing rings drifting behind the envelopes.
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.0 + i * 0.35, 0.025, 12, 80),
        new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.5 })
      );
      ring.position.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 4, -1.5 - i * 0.5);
      ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      scene.add(ring);
      rings.push(ring);
    }

    // Particle field.
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      particlePositions[i * 3] = (Math.random() - 0.5) * 18;
      particlePositions[i * 3 + 1] = (Math.random() - 0.5) * 8;
      particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 4 - 1;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const particles = new THREE.Points(
      particleGeometry,
      new THREE.PointsMaterial({ color: 0x6366f1, size: 0.05, transparent: true, opacity: 0.65 })
    );
    scene.add(particles);

    // Mouse parallax (lerped so it feels smooth, not twitchy).
    const mouse = { x: 0, y: 0 };
    const onMouseMove = (e: MouseEvent) => {
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('mousemove', onMouseMove);

    const clock = new THREE.Clock();
    let raf = 0;
    let running = !reducedMotion;
    let inView = true;

    const renderFrame = () => {
      // Delta time (clamped) keeps motion smooth at any frame rate and
      // prevents a jump after the tab was hidden or the frame stalled.
      const delta = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      for (const env of envelopes) {
        env.group.position.y = env.baseY + Math.sin(t * 0.5 + env.phase) * 0.25;
        env.group.rotation.x += env.rotSpeedX * delta;
        env.group.rotation.y += env.rotSpeedY * delta;
      }
      for (const ring of rings) {
        ring.rotation.x += 0.09 * delta;
        ring.rotation.y += 0.12 * delta;
      }
      particles.rotation.y = t * 0.02;
      const damp = 1 - Math.exp(-3 * delta);
      camera.position.x += (mouse.x * 0.6 - camera.position.x) * damp;
      camera.position.y += (-mouse.y * 0.4 - camera.position.y) * damp;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };

    const loop = () => {
      if (!running || !inView) return;
      raf = requestAnimationFrame(loop);
      renderFrame();
    };

    // Static frame for reduced motion, live loop otherwise.
    if (reducedMotion) {
      renderFrame();
    } else {
      loop();
    }

    const onVisibility = () => {
      const visible = document.visibilityState === 'visible';
      if (visible && !running) {
        running = true;
        clock.start();
        loop();
      } else if (!visible) {
        running = false;
        cancelAnimationFrame(raf);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        if (inView && running && !reducedMotion) {
          cancelAnimationFrame(raf);
          loop();
        }
      },
      { threshold: 0 }
    );
    observer.observe(container);

    const onResize = () => {
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      running = false;
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
      resizeObserver.disconnect();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else if (material) material.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-0 top-0 h-[880px] pointer-events-none"
      style={{
        maskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, black 55%, transparent 100%)'
      }}
    >
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  );
}

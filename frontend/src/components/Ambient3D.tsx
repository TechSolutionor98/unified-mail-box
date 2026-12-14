'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Lightweight Three.js ambient background: a slow particle field with
 * two wireframe shapes (icosahedron + torus) drifting in the brand
 * indigo/violet palette, with gentle mouse parallax.
 *
 * Used behind the auth brand panel. Absolute, pointer-events none.
 * Performance guards mirror ThreeHero: capped pixel ratio, fewer
 * particles on small screens, pauses when hidden/off-screen, one
 * static frame for reduced motion, full cleanup on unmount.
 */
export default function Ambient3D({ className = '' }: { className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;

    const isMobile = container.clientWidth < 640;
    const particleCount = isMobile ? 90 : 180;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100);
    camera.position.z = 9;

    // Particle field
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 6;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x818cf8,
      size: 0.045,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // Wireframe shapes
    const icoGeo = new THREE.IcosahedronGeometry(1.5, 1);
    const icoMat = new THREE.MeshBasicMaterial({ color: 0x6366f1, wireframe: true, transparent: true, opacity: 0.35 });
    const ico = new THREE.Mesh(icoGeo, icoMat);
    ico.position.set(3.2, 1.6, -1);
    scene.add(ico);

    const torusGeo = new THREE.TorusGeometry(1.1, 0.32, 12, 40);
    const torusMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, wireframe: true, transparent: true, opacity: 0.28 });
    const torus = new THREE.Mesh(torusGeo, torusMat);
    torus.position.set(-3.6, -1.8, -0.5);
    scene.add(torus);

    const ringGeo = new THREE.TorusGeometry(2.3, 0.015, 8, 90);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.4 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(ico.position);
    ring.rotation.x = Math.PI / 2.4;
    scene.add(ring);

    let mouseX = 0;
    let mouseY = 0;
    const onMouseMove = (e: MouseEvent) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    let raf = 0;
    let running = true;
    let last = performance.now();
    const clock = { t: 0 };

    const render = () => {
      renderer.render(scene, camera);
    };

    const tick = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock.t += dt;
      const t = clock.t;

      particles.rotation.y = t * 0.02;
      particles.rotation.x = Math.sin(t * 0.1) * 0.05;
      ico.rotation.x = t * 0.18;
      ico.rotation.y = t * 0.24;
      ico.position.y = 1.6 + Math.sin(t * 0.7) * 0.22;
      ring.position.y = ico.position.y;
      ring.rotation.z = t * 0.3;
      torus.rotation.x = t * 0.22;
      torus.rotation.y = t * 0.16;
      torus.position.y = -1.8 + Math.cos(t * 0.6) * 0.2;

      camera.position.x += (mouseX * 0.55 - camera.position.x) * 0.04;
      camera.position.y += (-mouseY * 0.4 - camera.position.y) * 0.04;
      camera.lookAt(0, 0, 0);

      render();
      raf = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!reducedMotion) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const onResize = () => {
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (reducedMotion) render();
    };
    window.addEventListener('resize', onResize);

    if (reducedMotion) {
      render();
    } else {
      raf = requestAnimationFrame(tick);
    }

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      particleGeo.dispose();
      particleMat.dispose();
      icoGeo.dispose();
      icoMat.dispose();
      torusGeo.dispose();
      torusMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} aria-hidden="true" className={`absolute inset-0 overflow-hidden pointer-events-none ${className}`} />;
}

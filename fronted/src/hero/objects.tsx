/**
 * Seven procedural objects that live inside the smoked-glass spheres of the
 * hero orbit. Every object mirrors the reference image:
 *
 *   mechanical gears · open book · black hole · chemistry beaker ·
 *   electronic chip · geometric crystal · classical bust
 *
 * Everything is built from Three.js primitives (no external model files, no
 * copied artwork). Each object owns its own animation loop layer.
 */

import { useMemo, useRef, type ComponentType } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useMotionSpeed } from "../hooks/useMotionSpeed";

type ObjectProps = { active: boolean };

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function createGearGeometry(
  teeth: number,
  outer: number,
  depth: number,
): THREE.ExtrudeGeometry {
  const root = outer * 0.8;
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  const point = (radius: number, angle: number): [number, number] => [
    Math.cos(angle) * radius,
    Math.sin(angle) * radius,
  ];

  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const [x0, y0] = point(root, a);
    if (i === 0) shape.moveTo(x0, y0);
    else shape.lineTo(x0, y0);
    shape.lineTo(...point(root, a + step * 0.18));
    shape.lineTo(...point(outer, a + step * 0.3));
    shape.lineTo(...point(outer, a + step * 0.55));
    shape.lineTo(...point(root, a + step * 0.68));
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, root * 0.44, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: depth * 0.16,
    bevelThickness: depth * 0.16,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function circuitTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  /* deep navy screen */
  const bg = ctx.createRadialGradient(256, 250, 20, 256, 256, 370);
  bg.addColorStop(0, "#08203d");
  bg.addColorStop(0.55, "#041020");
  bg.addColorStop(1, "#02070f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  /* rounded phone outline */
  ctx.save();
  ctx.strokeStyle = "#2f9dff";
  ctx.lineWidth = 4;
  ctx.shadowColor = "#3fc3ff";
  ctx.shadowBlur = 16;
  roundRect(54, 24, 404, 464, 44);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "rgba(22,70,140,0.28)";
  roundRect(64, 36, 384, 440, 36);
  ctx.fill();

  /* glowing circuit traces */
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "#31baff";
  ctx.shadowBlur = 8;
  ctx.strokeStyle = "#4eccff";
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const startY = 120 + i * 26;
    ctx.beginPath();
    ctx.moveTo(256 + side * 45, startY);
    ctx.lineTo(256 + side * (95 + (i % 4) * 22), startY);
    ctx.lineTo(256 + side * (120 + (i % 4) * 22), startY + (i % 3 === 0 ? -24 : 24));
    ctx.lineTo(256 + side * 175, startY + (i % 3 === 0 ? -24 : 24));
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const x = 112 + i * 56;
    ctx.beginPath();
    ctx.moveTo(x, 84);
    ctx.lineTo(x, 150);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, 362);
    ctx.lineTo(x, 432);
    ctx.stroke();
  }

  /* central chip */
  ctx.save();
  ctx.shadowColor = "#48d4ff";
  ctx.shadowBlur = 22;
  ctx.fillStyle = "#050c16";
  ctx.fillRect(186, 202, 140, 108);
  ctx.strokeStyle = "#7fe4ff";
  ctx.lineWidth = 3;
  ctx.strokeRect(186, 202, 140, 108);
  ctx.restore();
  ctx.fillStyle = "#63d8ff";
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(176, 212 + i * 12, 10, 5);
    ctx.fillRect(326, 212 + i * 12, 10, 5);
  }
  ctx.fillStyle = "rgba(140,235,255,0.9)";
  ctx.fillRect(216, 230, 80, 4);
  ctx.fillRect(216, 252, 62, 4);
  ctx.fillRect(216, 274, 44, 4);

  /* vias and pads */
  ctx.shadowBlur = 5;
  for (let i = 0; i < 26; i++) {
    const x = 86 + ((i * 79) % 340);
    const y = 70 + ((i * 131) % 380);
    ctx.fillStyle = i % 4 === 0 ? "#a9f0ff" : "#4fc6ff";
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function radialGlowTexture(inner: string, mid: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.45, mid);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function sparkleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  glow.addColorStop(0, "rgba(255,255,255,0.7)");
  glow.addColorStop(0.16, "rgba(238,228,255,0.22)");
  glow.addColorStop(1, "rgba(210,180,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(35.5, 28.5);
  ctx.lineTo(64, 32);
  ctx.lineTo(35.5, 35.5);
  ctx.lineTo(32, 64);
  ctx.lineTo(28.5, 35.5);
  ctx.lineTo(0, 32);
  ctx.lineTo(28.5, 28.5);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export { radialGlowTexture, sparkleTexture };

/* ------------------------------------------------------------------ */
/* 1. Mechanical gears                                                 */
/* ------------------------------------------------------------------ */

function Gear({
  teeth,
  radius,
  speed,
  position,
  active,
}: {
  teeth: number;
  radius: number;
  speed: number;
  position: [number, number, number];
  active: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const geometry = useMemo(
    () => createGearGeometry(teeth, radius, 0.06),
    [teeth, radius],
  );
  const spokes = useMemo(() => [0, 1, 2, 3], []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (ref.current) ref.current.rotation.z += dt * speed * (active ? 1.7 : 1);
  });

  return (
    <group ref={ref} position={position}>
      <mesh geometry={geometry}>
        <meshStandardMaterial
          color="#d9e1ea"
          metalness={0.86}
          roughness={0.32}
          emissive="#7e93ad"
          emissiveIntensity={0.16}
        />
      </mesh>
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[radius * 0.21, radius * 0.21, 0.08, 24]} />
        <meshStandardMaterial
          color="#c4cfdc"
          metalness={0.86}
          roughness={0.3}
          emissive="#7288a1"
          emissiveIntensity={0.15}
        />
      </mesh>
      {spokes.map((i) => (
        <mesh key={i} rotation-z={(i * Math.PI) / 4}>
          <boxGeometry args={[radius * 0.8, radius * 0.1, 0.04]} />
          <meshStandardMaterial
            color="#ced8e3"
            metalness={0.84}
            roughness={0.32}
            emissive="#788da5"
            emissiveIntensity={0.15}
          />
        </mesh>
      ))}
    </group>
  );
}

function MechanicalObject({ active }: ObjectProps) {
  return (
    <group scale={1.0}>
      <Gear teeth={14} radius={0.245} speed={0.55} position={[-0.06, 0.05, 0]} active={active} />
      <Gear teeth={10} radius={0.165} speed={-0.85} position={[0.18, -0.1, 0.02]} active={active} />
      <Gear teeth={8} radius={0.12} speed={1.25} position={[-0.16, -0.18, 0.03]} active={active} />
      <Gear teeth={7} radius={0.09} speed={-1.5} position={[0.09, 0.22, 0.04]} active={active} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Open book                                                        */
/* ------------------------------------------------------------------ */

function BookObject({ active }: ObjectProps) {
  const flutterRef = useRef<THREE.Mesh>(null);
  const speed = useMotionSpeed();

  useFrame((state) => {
    const t = state.clock.elapsedTime * speed;
    if (flutterRef.current) {
      flutterRef.current.rotation.z =
        0.08 + Math.sin(t * (active ? 2.4 : 1.2)) * 0.06;
    }
  });

  const cover = (
    <meshStandardMaterial
      color="#6f4c38"
      roughness={0.6}
      metalness={0.04}
      emissive="#2e1c10"
      emissiveIntensity={0.22}
    />
  );
  const pages = (
    <meshStandardMaterial
      color="#f6ead2"
      roughness={0.78}
      metalness={0}
      emissive="#ecd9b4"
      emissiveIntensity={0.2}
    />
  );

  return (
    <group scale={1.16} rotation-y={-0.35} rotation-x={0.44}>
      {/* spine */}
      <mesh position={[0, -0.012, 0]}>
        <boxGeometry args={[0.055, 0.045, 0.4]} />
        {cover}
      </mesh>

      {/* left half */}
      <group rotation-z={-0.44}>
        <mesh position={[-0.14, -0.012, 0]}>
          <boxGeometry args={[0.28, 0.025, 0.4]} />
          {cover}
        </mesh>
        {[0, 1, 2, 3].map((layer) => (
          <mesh key={layer} position={[-0.135, 0.01 + layer * 0.011, 0]}>
            <boxGeometry args={[0.26 - layer * 0.006, 0.009, 0.37 - layer * 0.008]} />
            {pages}
          </mesh>
        ))}
      </group>

      {/* right half */}
      <group rotation-z={0.44}>
        <mesh position={[0.14, -0.012, 0]}>
          <boxGeometry args={[0.28, 0.025, 0.4]} />
          {cover}
        </mesh>
        {[0, 1, 2].map((layer) => (
          <mesh key={layer} position={[0.135, 0.01 + layer * 0.011, 0]}>
            <boxGeometry args={[0.26 - layer * 0.006, 0.009, 0.37 - layer * 0.008]} />
            {pages}
          </mesh>
        ))}
        {/* fluttering top page */}
        <mesh ref={flutterRef} position={[0.125, 0.05, 0]}>
          <boxGeometry args={[0.25, 0.007, 0.36]} />
          <meshStandardMaterial
            color="#fffdf4"
            roughness={0.8}
            emissive="#fff3d6"
            emissiveIntensity={0.25}
          />
        </mesh>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Geometric crystal                                                */
/* ------------------------------------------------------------------ */

function CrystalObject({ active }: ObjectProps) {
  const ref = useRef<THREE.Group>(null);
  const speed = useMotionSpeed();
  const glowMap = useMemo(
    () => radialGlowTexture("rgba(120,190,255,0.75)", "rgba(60,110,255,0.2)"),
    [],
  );

  const outerEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.37, 0)),
    [],
  );
  const innerEdges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.22, 0)),
    [],
  );
  const coreGeometry = useMemo(() => new THREE.OctahedronGeometry(0.36, 0), []);
  const vertices = useMemo(
    () => [
      [0.37, 0, 0],
      [-0.37, 0, 0],
      [0, 0.37, 0],
      [0, -0.37, 0],
      [0, 0, 0.37],
      [0, 0, -0.37],
    ] as [number, number, number][],
    [],
  );

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05) * speed;
    const t = state.clock.elapsedTime * speed;
    if (!ref.current) return;
    ref.current.rotation.y += dt * (active ? 0.55 : 0.28);
    ref.current.rotation.x = Math.sin(t * 0.4) * 0.18;
  });

  return (
    <group ref={ref}>
      {/* deep blue crystal core */}
      <mesh geometry={coreGeometry}>
        <meshStandardMaterial
          color="#0e2a58"
          emissive="#1d5fc4"
          emissiveIntensity={0.55}
          roughness={0.3}
          metalness={0.25}
          transparent
          opacity={0.55}
        />
      </mesh>
      <lineSegments geometry={outerEdges}>
        <lineBasicMaterial color="#a9dcff" toneMapped={false} />
      </lineSegments>
      <lineSegments
        geometry={innerEdges}
        rotation={[Math.PI / 4, Math.PI / 4, 0]}
      >
        <lineBasicMaterial
          color="#69b4ff"
          transparent
          opacity={0.85}
          toneMapped={false}
        />
      </lineSegments>
      {vertices.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.015, 12, 12]} />
          <meshBasicMaterial color="#eaf7ff" toneMapped={false} />
        </mesh>
      ))}
      <sprite scale={[0.92, 0.92, 1]}>
        <spriteMaterial
          map={glowMap}
          color="#6fc9ff"
          transparent
          opacity={0.36}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <pointLight color="#57c4ff" intensity={active ? 2.2 : 1.4} distance={1.2} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Chemistry beaker with splash                                     */
/* ------------------------------------------------------------------ */

const FLASK_PROFILE = [
  new THREE.Vector2(0.0, -0.27),
  new THREE.Vector2(0.155, -0.27),
  new THREE.Vector2(0.2, -0.235),
  new THREE.Vector2(0.2, -0.215),
  new THREE.Vector2(0.08, 0.04),
  new THREE.Vector2(0.062, 0.1),
  new THREE.Vector2(0.062, 0.24),
  new THREE.Vector2(0.078, 0.262),
];

const LIQUID_PROFILE = [
  new THREE.Vector2(0.0, -0.272),
  new THREE.Vector2(0.2, -0.272),
  new THREE.Vector2(0.225, -0.25),
  new THREE.Vector2(0.15, -0.05),
  new THREE.Vector2(0.095, 0.02),
  new THREE.Vector2(0.0, 0.02),
];

const SPLASH_POINTS = [
  new THREE.Vector3(0.0, 0.25, 0),
  new THREE.Vector3(0.05, 0.32, 0.012),
  new THREE.Vector3(0.12, 0.4, 0.024),
  new THREE.Vector3(0.18, 0.48, 0.036),
  new THREE.Vector3(0.21, 0.56, 0.046),
];

const SPLASH_POINTS_2 = [
  new THREE.Vector3(-0.01, 0.26, 0.01),
  new THREE.Vector3(-0.06, 0.34, 0.02),
  new THREE.Vector3(-0.11, 0.43, 0.03),
  new THREE.Vector3(-0.135, 0.52, 0.04),
];

const SPLASH_POINTS_3 = [
  new THREE.Vector3(0.02, 0.26, 0.02),
  new THREE.Vector3(0.05, 0.35, 0.04),
  new THREE.Vector3(0.03, 0.44, 0.055),
  new THREE.Vector3(-0.01, 0.5, 0.065),
];

function BeakerObject({ active }: ObjectProps) {
  const speed = useMotionSpeed();
  const surfaceRef = useRef<THREE.Mesh>(null);
  const dropletsRef = useRef<THREE.Group>(null);
  const bubblesRef = useRef<THREE.Group>(null);
  const splashGroupRef = useRef<THREE.Group>(null);

  const flaskGeometry = useMemo(
    () => new THREE.LatheGeometry(FLASK_PROFILE, 48),
    [],
  );
  const liquidGeometry = useMemo(
    () => new THREE.LatheGeometry(LIQUID_PROFILE, 48),
    [],
  );
  const splashCurve = useMemo(
    () => new THREE.CatmullRomCurve3(SPLASH_POINTS),
    [],
  );
  const splashCurve2 = useMemo(
    () => new THREE.CatmullRomCurve3(SPLASH_POINTS_2),
    [],
  );
  const splashCurve3 = useMemo(
    () => new THREE.CatmullRomCurve3(SPLASH_POINTS_3),
    [],
  );
  const splashGeometry = useMemo(
    () => new THREE.TubeGeometry(splashCurve, 48, 0.023, 10, false),
    [splashCurve],
  );
  const splashGeometry2 = useMemo(
    () => new THREE.TubeGeometry(splashCurve2, 40, 0.013, 8, false),
    [splashCurve2],
  );
  const splashGeometry3 = useMemo(
    () => new THREE.TubeGeometry(splashCurve3, 32, 0.009, 8, false),
    [splashCurve3],
  );
  const dropletOffsets = useMemo(
    () => [0.08, 0.2, 0.33, 0.46, 0.6, 0.72, 0.84, 0.94],
    [],
  );
  const bubbleOffsets = useMemo(() => [0, 0.3, 0.6, 0.85], []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime * speed;
    const pace = active ? 1.6 : 1;

    if (surfaceRef.current) {
      surfaceRef.current.position.y = -0.045 + Math.sin(t * 1.6) * 0.006 * pace;
      surfaceRef.current.rotation.z += dt * 0.4 * speed * pace;
    }

    if (dropletsRef.current) {
      dropletsRef.current.children.forEach((child, i) => {
        const p = (dropletOffsets[i] + t * 0.16 * pace) % 1;
        child.position.copy(splashCurve.getPointAt(p));
        child.scale.setScalar(0.7 + Math.sin(p * Math.PI) * 0.6);
      });
    }

    if (bubblesRef.current) {
      bubblesRef.current.children.forEach((child, i) => {
        const p = (bubbleOffsets[i] + t * 0.22 * pace) % 1;
        child.position.y = -0.24 + p * 0.17;
        const s = 0.6 + Math.sin(p * Math.PI) * 0.5;
        child.scale.setScalar(s);
      });
    }

    if (splashGroupRef.current) {
      const target = active ? 1 : 0.4;
      splashGroupRef.current.scale.setScalar(
        THREE.MathUtils.lerp(
          splashGroupRef.current.scale.x,
          target,
          1 - Math.pow(0.004, dt),
        ),
      );
    }
  });

  return (
    <group scale={1.12}>
      <mesh geometry={flaskGeometry}>
        <meshPhysicalMaterial
          color="#c6e8ff"
          transparent
          opacity={0.18}
          roughness={0.03}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.05}
          envMapIntensity={0.55}
          emissive="#0a3358"
          emissiveIntensity={0.2}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <mesh geometry={liquidGeometry}>
        <meshStandardMaterial
          color="#0d55d6"
          emissive="#1e6bff"
          emissiveIntensity={0.5}
          roughness={0.1}
        />
      </mesh>

      {/* soft luminous core inside the liquid */}
      <mesh position={[0, -0.16, 0]}>
        <sphereGeometry args={[0.105, 24, 24]} />
        <meshBasicMaterial
          color="#8fe2ff"
          transparent
          opacity={0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={surfaceRef} rotation-x={-Math.PI / 2} position-y={-0.045}>
        <circleGeometry args={[0.125, 40]} />
        <meshStandardMaterial
          color="#57d8ff"
          emissive="#a5ecff"
          emissiveIntensity={0.55}
        />
      </mesh>

      {/* glass lip */}
      <mesh position-y={0.262} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.079, 0.006, 10, 40]} />
        <meshStandardMaterial
          color="#dff4ff"
          emissive="#9fdcf5"
          emissiveIntensity={0.4}
          roughness={0.15}
        />
      </mesh>

      {/* rising bubbles */}
      <group ref={bubblesRef}>
        {bubbleOffsets.map((_, i) => (
          <mesh key={i} position={[0.03 * ((i % 2) * 2 - 1), -0.2, 0.02 * (i - 1)]}>
            <sphereGeometry args={[0.015, 12, 12]} />
            <meshStandardMaterial
              color="#c9f4ff"
              emissive="#8fe6ff"
              emissiveIntensity={0.5}
            />
          </mesh>
        ))}
      </group>

      {/* splash tendrils + droplets erupting from the flask mouth */}
      <group ref={splashGroupRef}>
        <mesh geometry={splashGeometry}>
          <meshStandardMaterial
            color="#9fe8ff"
            emissive="#3ec1ff"
            emissiveIntensity={0.95}
            roughness={0.08}
            metalness={0.05}
          />
        </mesh>
        <mesh geometry={splashGeometry2}>
          <meshStandardMaterial
            color="#d0f6ff"
            emissive="#7adcff"
            emissiveIntensity={0.8}
            roughness={0.1}
          />
        </mesh>
        <mesh geometry={splashGeometry3}>
          <meshStandardMaterial
            color="#bfefff"
            emissive="#6ad4ff"
            emissiveIntensity={0.7}
            roughness={0.1}
          />
        </mesh>

        {/* thin water swirl around the flask neck */}
        <mesh position={[0, 0.3, 0]} rotation={[Math.PI / 2, 0, 0.25]}>
          <torusGeometry args={[0.092, 0.011, 8, 48, Math.PI * 1.55]} />
          <meshStandardMaterial
            color="#8fe4ff"
            emissive="#36b8ff"
            emissiveIntensity={0.85}
            roughness={0.08}
          />
        </mesh>

        {/* droplets travelling along the splash */}
        <group ref={dropletsRef}>
          {dropletOffsets.map((_, i) => (
            <mesh key={i}>
              <sphereGeometry args={[0.014, 12, 12]} />
              <meshStandardMaterial
                color="#c9f4ff"
                emissive="#66d8ff"
                emissiveIntensity={0.85}
                roughness={0.08}
              />
            </mesh>
          ))}
        </group>
        {/* static spray at the crest */}
        {[
          [0.23, 0.57, 0.05, 0.012],
          [0.19, 0.5, 0.06, 0.01],
          [-0.15, 0.53, 0.05, 0.011],
          [-0.1, 0.45, 0.06, 0.009],
          [0.05, 0.5, 0.07, 0.012],
          [0.0, 0.56, 0.05, 0.008],
        ].map(([x, y, z, s], i) => (
          <mesh key={i} position={[x, y, z]}>
            <sphereGeometry args={[s, 10, 10]} />
            <meshStandardMaterial
              color="#d8f8ff"
              emissive="#66d8ff"
              emissiveIntensity={0.75}
              roughness={0.1}
            />
          </mesh>
        ))}
      </group>

      <pointLight
        color="#4fcaff"
        intensity={active ? 2.2 : 1.5}
        distance={1.5}
        position={[0, 0.05, 0.2]}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Black hole with accretion disk                                   */
/* ------------------------------------------------------------------ */

const DISK_VERTEX_SHADER = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DISK_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vPos;
  void main() {
    float r = length(vPos.xy);
    float t = smoothstep(0.1, 0.36, r);
    /* thin white-hot inner edge + soft outer body */
    float inner = smoothstep(0.1, 0.128, r) * (1.0 - smoothstep(0.15, 0.19, r));
    float body = smoothstep(0.16, 0.22, r) * (1.0 - smoothstep(0.3, 0.36, r));
    vec3 hot = vec3(1.0, 0.93, 0.78);
    vec3 orange = vec3(1.0, 0.5, 0.14);
    vec3 violet = vec3(0.62, 0.28, 0.95);
    vec3 col = mix(hot, orange, smoothstep(0.12, 0.21, r));
    col = mix(col, violet, smoothstep(0.26, 0.36, r));
    float streak = 0.72 + 0.28 * sin(atan(vPos.y, vPos.x) * 14.0 + r * 20.0);
    float alpha = inner * 0.95 + body * streak * 0.55;
    gl_FragColor = vec4(col * (1.3 + 0.7 * (1.0 - t)), alpha);
  }
`;

function BlackHoleObject({ active }: ObjectProps) {
  const diskRef = useRef<THREE.Mesh>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const speed = useMotionSpeed();
  const glowMap = useMemo(
    () => radialGlowTexture("rgba(255,150,70,0.7)", "rgba(140,70,255,0.22)"),
    [],
  );

  const { positions, colors } = useMemo(() => {
    const count = 150;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 7) * 0.13;
      const radius = 0.15 + (((i * 37) % 100) / 100) * 0.2;
      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = Math.sin(angle) * radius;
      pos[i * 3 + 2] = ((((i * 53) % 100) / 100) - 0.5) * 0.03;
      const mix = (radius - 0.15) / 0.2;
      col[i * 3] = 1 - mix * 0.3;
      col[i * 3 + 1] = 0.8 - mix * 0.5;
      col[i * 3 + 2] = 0.42 + mix * 0.55;
    }
    return { positions: pos, colors: col };
  }, []);

  /* tiny stars sprinkled through the deep-space orb */
  const stars = useMemo(() => {
    const count = 70;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = ((i * 73) % 100) / 100;
      const v = ((i * 37) % 100) / 100;
      const w = ((i * 53) % 100) / 100;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.34 + w * 0.1;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    return pos;
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05) * speed;
    const pace = active ? 2 : 1;
    if (diskRef.current) diskRef.current.rotation.z += dt * 0.45 * pace;
    if (pointsRef.current) pointsRef.current.rotation.z -= dt * 0.3 * pace;
  });

  return (
    <group scale={0.92}>
      <sprite scale={[1.25, 1.25, 1]}>
        <spriteMaterial
          map={glowMap}
          color="#ff7a33"
          transparent
          opacity={0.26}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      {/* near-edge-on accretion disk */}
      <group rotation={[-1.2, 0.22, -0.3]}>
        <mesh ref={diskRef}>
          <ringGeometry args={[0.1, 0.36, 96, 1]} />
          <shaderMaterial
            vertexShader={DISK_VERTEX_SHADER}
            fragmentShader={DISK_FRAGMENT_SHADER}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>

        <points ref={pointsRef}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[positions, 3]} />
            <bufferAttribute attach="attributes-color" args={[colors, 3]} />
          </bufferGeometry>
          <pointsMaterial
            size={0.014}
            vertexColors
            sizeAttenuation
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </points>
      </group>

      {/* photon ring facing the viewer */}
      <mesh position-z={0.03}>
        <ringGeometry args={[0.1, 0.109, 64]} />
        <meshBasicMaterial
          color="#ffe9c4"
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* event horizon */}
      <mesh>
        <sphereGeometry args={[0.1, 32, 32]} />
        <meshBasicMaterial color="#000000" />
      </mesh>

      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[stars, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.006}
          color="#cfe4ff"
          transparent
          opacity={0.8}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </points>

      <pointLight
        color="#ff8a3d"
        intensity={active ? 2.2 : 1.5}
        distance={1.2}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Electronic chip                                                  */
/* ------------------------------------------------------------------ */

function ChipObject({ active }: ObjectProps) {
  const texture = useMemo(() => circuitTexture(), []);
  const boardRef = useRef<THREE.MeshStandardMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const speed = useMotionSpeed();
  const glowMap = useMemo(
    () => radialGlowTexture("rgba(90,200,255,0.7)", "rgba(40,120,255,0.18)"),
    [],
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime * speed;
    const pulse = Math.sin(t * 2.4) * 0.5 + 0.5;
    const pace = active ? 1.6 : 1;
    if (boardRef.current) {
      boardRef.current.emissiveIntensity = 1.0 + pulse * 0.5 * pace;
    }
    if (lightRef.current) {
      lightRef.current.intensity = 1.1 + pulse * 1.5 * pace;
    }
  });

  return (
    <group scale={1.16} rotation-y={-0.26} rotation-x={0.06}>
      <sprite scale={[1.15, 1.15, 1]} position-z={-0.06}>
        <spriteMaterial
          map={glowMap}
          color="#59c8ff"
          transparent
          opacity={0.34}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      {/* upright PCB / phone board */}
      <mesh>
        <boxGeometry args={[0.4, 0.5, 0.035]} />
        <meshStandardMaterial
          ref={boardRef}
          map={texture}
          emissiveMap={texture}
          emissive="#cfeeff"
          emissiveIntensity={1.2}
          color="#dfefff"
          roughness={0.42}
          metalness={0.3}
        />
      </mesh>

      {/* raised chip die */}
      <mesh position-z={0.026}>
        <boxGeometry args={[0.13, 0.105, 0.016]} />
        <meshStandardMaterial color="#04080f" roughness={0.25} metalness={0.7} />
      </mesh>
      <mesh position-z={0.035}>
        <boxGeometry args={[0.105, 0.08, 0.004]} />
        <meshBasicMaterial color="#2fa6d8" toneMapped={false} />
      </mesh>

      <pointLight
        ref={lightRef}
        color="#4fcaff"
        intensity={1.4}
        distance={1.2}
        position={[0, 0.18, 0.1]}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Classical bust                                                   */
/* ------------------------------------------------------------------ */

function BustObject({ active }: ObjectProps) {
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const speed = useMotionSpeed();

  useFrame((state) => {
    const t = state.clock.elapsedTime * speed;
    if (groupRef.current) {
      groupRef.current.rotation.y =
        -0.45 + Math.sin(t * 0.35) * 0.18 * (active ? 1.4 : 1);
    }
    if (lightRef.current) {
      const orbit = t * (active ? 0.85 : 0.5);
      lightRef.current.position.set(
        Math.cos(orbit) * 0.45,
        0.28 + Math.sin(t * 0.5) * 0.08,
        Math.sin(orbit) * 0.45,
      );
    }
  });

  const marble = (
    <meshStandardMaterial
      color="#e9e0d0"
      roughness={0.54}
      metalness={0.03}
      emissive="#cdbfa8"
      emissiveIntensity={0.1}
    />
  );
  const hairMaterial = (
    <meshStandardMaterial color="#ded3c0" roughness={0.62} metalness={0.02} />
  );

  return (
    <group ref={groupRef} scale={1.12}>
      {/* chest */}
      <mesh position-y={-0.16} scale={[1.2, 0.66, 0.8]}>
        <sphereGeometry args={[0.17, 32, 24]} />
        {marble}
      </mesh>
      <mesh position-y={-0.24} scale={[1.05, 0.28, 0.7]}>
        <sphereGeometry args={[0.16, 32, 16]} />
        {marble}
      </mesh>
      {/* neck */}
      <mesh position-y={-0.02}>
        <cylinderGeometry args={[0.052, 0.07, 0.11, 24]} />
        {marble}
      </mesh>
      {/* head */}
      <mesh position-y={0.1} scale={[0.86, 1.08, 0.94]}>
        <sphereGeometry args={[0.118, 32, 32]} />
        {marble}
      </mesh>
      {/* jaw / chin */}
      <mesh position={[0, 0.045, 0.036]} scale={[0.72, 0.55, 0.72]}>
        <sphereGeometry args={[0.085, 24, 20]} />
        {marble}
      </mesh>
      {/* nose */}
      <mesh position={[0, 0.1, 0.108]} rotation-x={Math.PI / 2.35}>
        <coneGeometry args={[0.022, 0.07, 16]} />
        {marble}
      </mesh>
      {/* ears */}
      <mesh position={[0.096, 0.1, 0]}>
        <sphereGeometry args={[0.025, 16, 16]} />
        {marble}
      </mesh>
      <mesh position={[-0.096, 0.1, 0]}>
        <sphereGeometry args={[0.025, 16, 16]} />
        {marble}
      </mesh>
      {/* hair cap */}
      <mesh position={[0, 0.15, -0.012]}>
        <sphereGeometry
          args={[0.123, 32, 32, 0, Math.PI * 2, 0, Math.PI * 0.5]}
        />
        {hairMaterial}
      </mesh>
      {/* curls */}
      {Array.from({ length: 9 }).map((_, i) => {
        const angle = (i / 9) * Math.PI * 2;
        return (
          <mesh
            key={i}
            position={[
              Math.cos(angle) * 0.1,
              0.185 + Math.sin(i * 1.7) * 0.018,
              Math.sin(angle) * 0.1 - 0.02,
            ]}
          >
            <sphereGeometry args={[0.028, 14, 14]} />
            {hairMaterial}
          </mesh>
        );
      })}
      {/* simple toga fold */}
      <mesh position={[0.09, -0.18, 0.07]} rotation-z={0.4}>
        <boxGeometry args={[0.11, 0.02, 0.04]} />
        <meshStandardMaterial color="#eee8dc" roughness={0.6} />
      </mesh>

      <pointLight
        ref={lightRef}
        color="#dfe8ff"
        intensity={2.4}
        distance={1.3}
        position={[0.3, 0.28, 0.3]}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */

export const OBJECT_COMPONENTS: Record<
  string,
  ComponentType<{ active: boolean }>
> = {
  mechanical: MechanicalObject,
  literature: BookObject,
  physics: BlackHoleObject,
  chemistry: BeakerObject,
  computer: ChipObject,
  mathematics: CrystalObject,
  arts: BustObject,
};

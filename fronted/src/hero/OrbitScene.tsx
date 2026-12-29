import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import * as THREE from "three";
import {
  FIELDS,
  nearestFieldIndex,
  rotationForField,
  type FieldDef,
} from "../data/fields";
import {
  OBJECT_COMPONENTS,
  radialGlowTexture,
  sparkleTexture,
} from "./objects";
import type { OrbitState } from "./orbitState";

/* ------------------------------------------------------------------ */
/* Composition constants — fitted numerically against the reference    */
/* ------------------------------------------------------------------ */

/** Semi-width (world X) of the ellipse the seven orbs travel on. */
const A = 3.3631;
/** Semi-depth (world Z) of the orb ellipse. */
const B = 1.9217;
/** The visible orbit ring is a wider, flatter ellipse of its own. */
const RING_A = 4.1087;
const RING_B = 2.9369;
/** Base height of the orb centres. */
const ORBIT_Y = 0.0941;
/** Height of the thin luminous ring. */
const RING_Y = 0.057;
/** Height of the light pool on the ring plane. */
const FLOOR_Y = RING_Y + 0.012;
/** How far the active orb floats above the base orbit. */
const ACTIVE_LIFT = 0.3496;
/** Bead angles on the ring, degrees. */
const BEAD_ANGLES = [12, 58, 112, 168, 214, 262, 318, 344];
const SPARKLE_ANGLES = [26, 74, 136, 196, 238, 286, 334];

/**
 * Screen-relative size of every orb. The back orbs are pushed larger in
 * world space so that 3D perspective gives the reference's on-screen sizes.
 */
const ORB_SCALES: Record<string, number> = {
  mechanical: 1.04,
  literature: 1.12,
  physics: 1.02,
  chemistry: 1.44,
  computer: 0.98,
  mathematics: 1.1,
  arts: 0.94,
};

type ShellTint = {
  /** interior gradient — top (dark) */
  top: string;
  /** interior gradient — bottom glow */
  bottom: string;
  /** smoky tint of the front glass veil */
  veil: string;
  /** colour of the fresnel rim */
  rim: string;
};

const SHELL_TINTS: Record<string, ShellTint> = {
  mechanical: { top: "#1b142c", bottom: "#7a629c", veil: "#241a3d", rim: "#e2e8ff" },
  literature: { top: "#211723", bottom: "#8a615a", veil: "#241a2c", rim: "#f4e4de" },
  physics: { top: "#120b22", bottom: "#4a2a72", veil: "#190e2e", rim: "#cdb4ff" },
  chemistry: { top: "#0b1433", bottom: "#17408f", veil: "#101838", rim: "#c6ecff" },
  computer: { top: "#0a1628", bottom: "#175a9a", veil: "#0e1d36", rim: "#bfe3ff" },
  mathematics: { top: "#111636", bottom: "#34459e", veil: "#121a3b", rim: "#c9d8ff" },
  arts: { top: "#1a1231", bottom: "#6b4f9c", veil: "#201635", rim: "#e4d6ff" },
};

class RingCurve extends THREE.Curve<THREE.Vector3> {
  constructor() {
    super();
  }

  override getPoint(u: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = u * Math.PI * 2;
    return target.set(RING_A * Math.sin(angle), RING_Y, RING_B * Math.cos(angle));
  }
}

type SystemProps = {
  stateRef: RefObject<OrbitState>;
  selected: number;
  onSelect: (index: number) => void;
};

/* ------------------------------------------------------------------ */
/* Interior gradient (back wall of the smoked glass)                   */
/* ------------------------------------------------------------------ */

const BACKDROP_VERTEX = /* glsl */ `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BACKDROP_FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  varying vec3 vLocal;
  void main() {
    float h = clamp(vLocal.y / 0.5, -1.0, 1.0);
    vec3 col = mix(uBottom, uTop, smoothstep(-0.85, 0.9, h));
    /* luminous pool in the lower part of the glass */
    float pool = smoothstep(0.02, -0.62, h) *
      (1.0 - smoothstep(0.0, 0.9, length(vLocal.xz) / 0.5));
    col += uBottom * pool * 0.22;
    /* very subtle vertical sheen */
    col += uTop * 0.15 * smoothstep(0.1, 0.75, h);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/* Smoked-glass orb                                                    */
/* ------------------------------------------------------------------ */

const FRESNEL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRESNEL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float facing = abs(dot(vNormalView, vViewDir));
    float fresnel = pow(1.0 - facing, 2.9);
    /* a second, tighter rim keeps the silhouette crisp */
    fresnel += pow(1.0 - facing, 8.0) * 0.5;
    gl_FragColor = vec4(uColor, clamp(fresnel * uStrength, 0.0, 1.0));
  }
`;

function GlassShell({
  tint,
  onMaterial,
}: {
  tint: ShellTint;
  onMaterial: (material: THREE.ShaderMaterial | null) => void;
}) {
  const backdropUniforms = useMemo(
    () => ({
      uTop: { value: new THREE.Color(tint.top) },
      uBottom: { value: new THREE.Color(tint.bottom) },
    }),
    [tint],
  );
  const rimUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(tint.rim) },
      uStrength: { value: 0.85 },
    }),
    [tint],
  );

  return (
    <group>
      {/* opaque dark back wall — hides the ring and makes the smoke */}
      <mesh renderOrder={0}>
        <sphereGeometry args={[0.485, 48, 48]} />
        <shaderMaterial
          vertexShader={BACKDROP_VERTEX}
          fragmentShader={BACKDROP_FRAGMENT}
          uniforms={backdropUniforms}
          side={THREE.BackSide}
        />
      </mesh>

      {/* dark, glossy front veil over the exhibit */}
      <mesh renderOrder={6}>
        <sphereGeometry args={[0.5, 64, 64]} />
        <meshPhysicalMaterial
          color={tint.veil}
          transparent
          opacity={0.28}
          roughness={0.12}
          metalness={0}
          clearcoat={0.7}
          clearcoatRoughness={0.15}
          envMapIntensity={0.25}
          depthWrite={false}
        />
      </mesh>

      {/* bright fresnel rim */}
      <mesh scale={1.008} renderOrder={7}>
        <sphereGeometry args={[0.5, 48, 48]} />
        <shaderMaterial
          ref={(material) => {
            onMaterial(material as THREE.ShaderMaterial | null);
          }}
          vertexShader={FRESNEL_VERTEX_SHADER}
          fragmentShader={FRESNEL_FRAGMENT_SHADER}
          uniforms={rimUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Orbit system                                                        */
/* ------------------------------------------------------------------ */

function OrbitSystem({ stateRef, selected, onSelect }: SystemProps) {
  const orbRefs = useRef<(THREE.Group | null)[]>([]);
  const fresnelRefs = useRef<(THREE.ShaderMaterial | null)[]>([]);
  const glowRef = useRef<THREE.Group>(null);
  const nearestRef = useRef(selected);
  const liftRefs = useRef<number[]>(FIELDS.map(() => 0));

  const ringGeometry = useMemo(
    () => new THREE.TubeGeometry(new RingCurve(), 300, 0.009, 8, true),
    [],
  );
  const haloGeometry = useMemo(
    () => new THREE.TubeGeometry(new RingCurve(), 300, 0.02, 8, true),
    [],
  );
  const glowTexture = useMemo(
    () => radialGlowTexture("rgba(255,255,255,0.95)", "rgba(190,160,255,0.32)"),
    [],
  );
  const sparkleMap = useMemo(() => sparkleTexture(), []);

  const beads = useMemo(
    () =>
      BEAD_ANGLES.map((deg, index) => {
        const r = (deg * Math.PI) / 180;
        const sizes = [0.042, 0.03, 0.05, 0.026, 0.038, 0.032, 0.046, 0.028];
        return {
          position: [
            RING_A * Math.sin(r),
            RING_Y + 0.012,
            RING_B * Math.cos(r),
          ] as [number, number, number],
          size: sizes[index % sizes.length],
        };
      }),
    [],
  );

  const sparkles = useMemo(
    () =>
      SPARKLE_ANGLES.map((deg, index) => {
        const r = (deg * Math.PI) / 180;
        const lift = [0.05, 0.14, 0.06, 0.18, 0.05, 0.12, 0.08][index];
        return {
          position: [
            RING_A * Math.sin(r),
            RING_Y + lift,
            RING_B * Math.cos(r),
          ] as [number, number, number],
          scale: [0.14, 0.2, 0.115, 0.165, 0.125, 0.175, 0.15][index],
          phase: index * 1.37,
        };
      }),
    [],
  );
  const sparkleRefs = useRef<(THREE.Sprite | null)[]>([]);

  useFrame((frameState, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const orbit = stateRef.current;
    const time = frameState.clock.elapsedTime;

    /* --- motion machine ------------------------------------------- */
    if (orbit.mode === "inertia") {
      orbit.rotation += orbit.velocity;
      orbit.velocity *= Math.pow(0.0025, dt);
      if (Math.abs(orbit.velocity) < 0.004) {
        orbit.mode = "snap";
        orbit.snapFrom = orbit.rotation;
        orbit.snapTo = rotationForField(
          nearestFieldIndex(orbit.rotation),
          orbit.rotation,
        );
        orbit.snapT = 0;
      }
    } else if (orbit.mode === "snap") {
      orbit.snapT = Math.min(1, orbit.snapT + dt / 0.75);
      const eased = 1 - Math.pow(1 - orbit.snapT, 3);
      orbit.rotation = orbit.snapFrom + (orbit.snapTo - orbit.snapFrom) * eased;
      if (orbit.snapT >= 1) {
        orbit.mode = "idle";
        orbit.rotation = orbit.snapTo;
        orbit.idleAnchor = orbit.snapTo;
      }
    } else if (orbit.mode === "idle") {
      orbit.rotation = orbit.idleAnchor + Math.sin(time * 0.45) * 0.02;
    }

    /* --- live selection while dragging / flinging ------------------ */
    if (orbit.mode === "drag" || orbit.mode === "inertia") {
      const nearest = nearestFieldIndex(orbit.rotation);
      if (nearest !== nearestRef.current) {
        nearestRef.current = nearest;
        onSelect(nearest);
      }
    }

    /* --- place the seven smoked-glass orbs ------------------------- */
    FIELDS.forEach((field: FieldDef, index: number) => {
      const orb = orbRefs.current[index];
      if (!orb) return;
      const angle = (field.angle * Math.PI) / 180 + orbit.rotation;
      const x = A * Math.sin(angle);
      const z = B * Math.cos(angle);
      const depth = (z + B) / (2 * B); // 0 back … 1 front
      const isActive = index === selected;

      const lifts = liftRefs.current;
      lifts[index] = THREE.MathUtils.lerp(
        lifts[index] ?? 0,
        isActive ? ACTIVE_LIFT : 0,
        1 - Math.pow(0.004, dt),
      );

      orb.position.set(
        x,
        ORBIT_Y + lifts[index] + Math.sin(time * 0.8 + index * 1.7) * 0.018,
        z,
      );

      const baseScale = ORB_SCALES[field.id] ?? 0.98;
      const targetScale = baseScale * (isActive ? 1.03 : 1);
      const smoothed = THREE.MathUtils.lerp(
        orb.scale.x,
        targetScale,
        1 - Math.pow(0.00008, dt),
      );
      orb.scale.setScalar(smoothed);

      const shell = fresnelRefs.current[index];
      if (shell?.uniforms.uStrength) {
        const target = 0.28 + depth * 0.22 + (isActive ? 0.28 : 0);
        shell.uniforms.uStrength.value = THREE.MathUtils.lerp(
          shell.uniforms.uStrength.value,
          target,
          1 - Math.pow(0.001, dt),
        );
      }
    });

    /* --- light pool follows the active orb ------------------------ */
    const activeField = FIELDS[selected];
    if (activeField && glowRef.current) {
      const angle = (activeField.angle * Math.PI) / 180 + orbit.rotation;
      glowRef.current.position.x = THREE.MathUtils.lerp(
        glowRef.current.position.x,
        A * Math.sin(angle),
        1 - Math.pow(0.002, dt),
      );
    }

    /* --- sparkles twinkle ----------------------------------------- */
    sparkleRefs.current.forEach((sprite, index) => {
      if (!sprite) return;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 1.3 + sparkles[index].phase);
      (sprite.material as THREE.SpriteMaterial).opacity = twinkle;
    });
  });

  return (
    <group>
      {/* wide orbit ring — thin white-lavender line, soft glow, always
          behind the glass orbs */}
      {/* soft halo hugging the ring line */}
      <mesh geometry={haloGeometry} renderOrder={-5}>
        <meshBasicMaterial
          color="#b795ff"
          transparent
          opacity={0.14}
          blending={THREE.AdditiveBlending}
          depthTest
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={ringGeometry} renderOrder={-4}>
        <meshBasicMaterial
          color="#e2d6ff"
          toneMapped={false}
          depthTest
          depthWrite={false}
        />
      </mesh>

      {/* dark violet beads riding the ring */}
      {beads.map((bead, index) => (
        <mesh key={index} position={bead.position} renderOrder={-3}>
          <sphereGeometry args={[bead.size, 20, 20]} />
          <meshStandardMaterial
            color="#2b1a52"
            metalness={0.55}
            roughness={0.28}
            emissive="#6f4fc0"
            emissiveIntensity={0.25}
          />
        </mesh>
      ))}

      {/* tiny four-point sparkles along the orbit */}
      {sparkles.map((sparkle, index) => (
        <sprite
          key={index}
          ref={(el) => {
            sparkleRefs.current[index] = el;
          }}
          position={sparkle.position}
          scale={sparkle.scale}
          renderOrder={-2}
        >
          <spriteMaterial
            map={sparkleMap}
            color="#e7dcff"
            transparent
            opacity={0.8}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            depthTest
            toneMapped={false}
          />
        </sprite>
      ))}

      {/* the luminous pool under the active orb */}
      <group ref={glowRef} position={[0, FLOOR_Y, RING_B * 0.985]}>
        <mesh rotation-x={-Math.PI / 2} renderOrder={-2}>
          <planeGeometry args={[1.25, 0.36]} />
          <meshBasicMaterial
            map={glowTexture}
            transparent
            opacity={0.34}
            depthWrite={false}
            depthTest
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} scale={[0.95, 1, 0.26]} renderOrder={-1}>
          <ringGeometry args={[0.437, 0.448, 64]} />
          <meshBasicMaterial
            color="#c9b8f5"
            transparent
            opacity={0.5}
            depthWrite={false}
            depthTest
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* the seven glass orbs */}
      {FIELDS.map((field, index) => {
        const ObjectRenderer = OBJECT_COMPONENTS[field.id];
        return (
          <group
            key={field.id}
            ref={(el) => {
              orbRefs.current[index] = el;
            }}
          >
            {ObjectRenderer ? <ObjectRenderer active={index === selected} /> : null}
            <GlassShell
              tint={SHELL_TINTS[field.id] ?? SHELL_TINTS.mechanical}
              onMaterial={(material) => {
                fresnelRefs.current[index] = material;
              }}
            />
          </group>
        );
      })}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

function ResponsiveCamera() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);

  useLayoutEffect(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    const aspect = size.width / Math.max(size.height, 1);
    const portrait = aspect < 0.9;
    const fov = portrait ? 46 : 34;
    const pullBack = Math.max(1, 1.62 / aspect);
    const camZ = portrait
      ? 20.4
      : Math.min(8.4257 * pullBack, 13.2);
    const lookY = portrait ? -2.9 : -0.87475;
    const camY = lookY + 0.42031 * camZ;
    perspective.fov = fov;
    perspective.position.set(0, camY, camZ);
    perspective.lookAt(0, lookY, 0);
    perspective.updateProjectionMatrix();
  }, [camera, size]);

  return null;
}

export type OrbitSceneProps = {
  stateRef: RefObject<OrbitState>;
  selected: number;
  onSelect: (index: number) => void;
};

export default function OrbitScene({
  stateRef,
  selected,
  onSelect,
}: OrbitSceneProps) {
  return (
    <Canvas
      dpr={[1, 1.8]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 2.67, 8.43], fov: 34, near: 0.1, far: 60 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.02;
      }}
    >
      <ResponsiveCamera />

      <ambientLight intensity={1.15} />
      <directionalLight position={[4, 6, 4]} intensity={2.15} color="#fff6ff" />
      <directionalLight
        position={[-4, 2, -2]}
        intensity={0.85}
        color="#cfc0ff"
      />
      <directionalLight
        position={[0, -3, 5]}
        intensity={0.35}
        color="#a9b8ff"
      />
      <pointLight
        position={[0, 1.2, 5.5]}
        intensity={0.55}
        color="#e9dcff"
        distance={12}
      />

      <OrbitSystem stateRef={stateRef} selected={selected} onSelect={onSelect} />

      <Environment resolution={128} frames={1}>
        <Lightformer
          form="circle"
          intensity={1.1}
          position={[-3, 4, 3]}
          scale={[4.2, 4.2, 1]}
          color="#ffffff"
        />
        <Lightformer
          form="ring"
          intensity={0.55}
          position={[4, 1.5, 1]}
          scale={[3, 3, 1]}
          color="#e4d7ff"
        />
        <Lightformer
          form="circle"
          intensity={0.35}
          position={[0, -2, 3]}
          scale={[3.4, 3.4, 1]}
          color="#ffe9f6"
        />
      </Environment>

      <EffectComposer>
        <Bloom
          intensity={0.42}
          luminanceThreshold={0.9}
          luminanceSmoothing={0.24}
          mipmapBlur
          radius={0.3}
        />
      </EffectComposer>
    </Canvas>
  );
}

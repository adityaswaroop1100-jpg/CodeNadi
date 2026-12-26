import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { MotionValue } from 'motion/react';
import { useMemo } from 'react';
import * as THREE from 'three';
import { wetObsidianFragmentShader, wetObsidianVertexShader } from './wetObsidianShader';

interface ObsidianPlaneProps {
  pointerX: MotionValue<number>;
  pointerY: MotionValue<number>;
  veins: number;
  webbing: number;
  rim: number;
}

function ObsidianPlane({ pointerX, pointerY, veins, webbing, rim }: ObsidianPlaneProps) {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: wetObsidianVertexShader,
        fragmentShader: wetObsidianFragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uResolution: { value: new THREE.Vector2(1, 1) },
          uPointer: { value: new THREE.Vector2(0, 0) },
          uVeins: { value: 1.0 },
          uWebbing: { value: 1.0 },
          uRim: { value: 1.0 },
        },
      }),
    [],
  );

  useFrame((state) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    (u.uResolution.value as THREE.Vector2).set(size.width * dpr, size.height * dpr);
    (u.uPointer.value as THREE.Vector2).set(pointerX.get(), pointerY.get());
    u.uVeins.value = veins;
    u.uWebbing.value = webbing;
    u.uRim.value = rim;
  });

  return (
    <mesh frustumCulled={false} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

export interface WetObsidianCanvasProps {
  pointerX: MotionValue<number>;
  pointerY: MotionValue<number>;
  veins: number;
  webbing: number;
  rim: number;
  dpr: number;
  onContextLost?: () => void;
}

export default function WetObsidianCanvas({
  pointerX,
  pointerY,
  veins,
  webbing,
  rim,
  dpr,
  onContextLost,
}: WetObsidianCanvasProps) {
  return (
    <Canvas
      dpr={dpr}
      orthographic
      gl={{ alpha: false, antialias: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          onContextLost?.();
        });
      }}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
      aria-label="3D raymarched wet obsidian liquid material study"
    >
      <ObsidianPlane
        pointerX={pointerX}
        pointerY={pointerY}
        veins={veins}
        webbing={webbing}
        rim={rim}
      />
    </Canvas>
  );
}

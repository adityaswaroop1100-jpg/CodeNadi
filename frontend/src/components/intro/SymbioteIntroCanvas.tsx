import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { MotionValue } from 'motion/react';
import { useMemo } from 'react';
import * as THREE from 'three';
import { symbioteFragmentShader, symbioteVertexShader } from './symbioteShader';

interface LiquidPlaneProps {
  progress: MotionValue<number>;
}

function LiquidPlane({ progress }: LiquidPlaneProps) {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: symbioteVertexShader,
        fragmentShader: symbioteFragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uProgress: { value: 0 },
          uResolution: { value: new THREE.Vector2(1, 1) },
        },
      }),
    [],
  );

  useFrame((state) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    // The uniform is driven by a Framer Motion MotionValue animated with animate().
    u.uProgress.value = progress.get();
    (u.uResolution.value as THREE.Vector2).set(size.width * dpr, size.height * dpr);
  });

  return (
    <mesh frustumCulled={false} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

export interface SymbioteIntroCanvasProps {
  progress: MotionValue<number>;
  /** Device pixel ratio for the shader; lowered on mobile. */
  dpr: number;
  onContextLost?: () => void;
}

/** Full-screen transparent WebGL canvas rendering the symbiote liquid shader. */
export default function SymbioteIntroCanvas({ progress, dpr, onContextLost }: SymbioteIntroCanvasProps) {
  return (
    <Canvas
      className="sym-intro-canvas"
      dpr={dpr}
      orthographic
      gl={{ alpha: true, antialias: false, powerPreference: 'high-performance', premultipliedAlpha: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          onContextLost?.();
        });
      }}
      aria-hidden="true"
    >
      <LiquidPlane progress={progress} />
    </Canvas>
  );
}

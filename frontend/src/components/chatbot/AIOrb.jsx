// frontend/src/components/chatbot/AIOrb.jsx
// 3D AI orb — react-three-fiber. Breathing distorted sphere with a gold ring.
// Degrades to a CSS orb if WebGL fails (error boundary below).

import { Suspense, useRef, Component } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, MeshDistortMaterial, Sparkles, Html } from "@react-three/drei";
// import * as THREE from "three";
import { C } from "../../styles/theme";

const OrbCore = ({ loading, unread }) => {
  const mesh = useRef(null);
  const ring = useRef(null);

  useFrame((state, delta) => {
    if (mesh.current) {
      mesh.current.rotation.y += delta * 0.4;
      mesh.current.rotation.x += delta * 0.15;
    }
    if (ring.current) {
      ring.current.rotation.z += delta * 0.8;
      ring.current.rotation.x =
        Math.PI / 2.6 + Math.sin(state.clock.elapsedTime * 0.6) * 0.15;
    }
  });

  return (
    <group>
      <Float speed={2} rotationIntensity={0.4} floatIntensity={0.8}>
        <mesh ref={mesh}>
          <sphereGeometry args={[1, 64, 64]} />
          <MeshDistortMaterial
            color={loading ? C.light : C.primary}
            emissive={loading ? C.gold : C.dark}
            emissiveIntensity={loading ? 0.5 : 0.25}
            distort={loading ? 0.55 : 0.35}
            speed={loading ? 4 : 2}
            roughness={0.15}
            metalness={0.6}
          />
        </mesh>
        <mesh ref={ring}>
          <torusGeometry args={[1.45, 0.045, 16, 100]} />
          <meshStandardMaterial
            color={C.gold}
            emissive={C.gold}
            emissiveIntensity={0.7}
            metalness={0.8}
            roughness={0.2}
          />
        </mesh>
        <Sparkles
          count={loading ? 30 : 14}
          scale={3.4}
          size={2.5}
          speed={0.5}
          color={C.goldLight}
        />
      </Float>
      {unread > 0 && (
        <Html center position={[1.5, 1.5, 0]}>
          <div
            style={{
              background: "#EF4444",
              color: "#fff",
              width: 20,
              height: 20,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              fontWeight: 800,
              border: "2px solid #fff",
              boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
            }}
          >
            {unread}
          </div>
        </Html>
      )}
    </group>
  );
};

// CSS fallback if WebGL is unavailable
const CssOrb = ({ size, loading, unread }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      background: `radial-gradient(circle at 30% 30%, ${C.light}, ${C.primary} 55%, ${C.dark})`,
      boxShadow: `0 4px 20px ${C.primary}66, inset -4px -6px 12px rgba(0,0,0,0.35)`,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "#fff",
      fontSize: size * 0.42,
      animation: loading
        ? "orbPulse 1.2s ease-in-out infinite"
        : "orbBreathe 3s ease-in-out infinite",
      position: "relative",
    }}
  >
    ✦
    {unread > 0 && (
      <span
        style={{
          position: "absolute",
          top: -3,
          right: -3,
          background: "#EF4444",
          color: "#fff",
          width: 18,
          height: 18,
          borderRadius: "50%",
          fontSize: 10,
          fontWeight: 800,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          border: "2px solid #fff",
        }}
      >
        {unread}
      </span>
    )}
  </div>
);

class WebGLBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const AIOrb = ({ size = 52, loading = false, unread = 0 }) => (
  <WebGLBoundary
    fallback={<CssOrb size={size} loading={loading} unread={unread} />}
  >
    <Suspense
      fallback={
        <div
          style={{
            width: size,
            height: size,
            display: "grid",
            placeItems: "center",
          }}
        >
          <CssOrb size={size} loading={loading} unread={unread} />
        </div>
      }
    >
      <div
        style={{
          width: size,
          height: size,
          cursor: "pointer",
          filter: "drop-shadow(0 6px 16px rgba(26,58,173,0.45))",
        }}
      >
        <Canvas
          camera={{ position: [0, 0, 4.2], fov: 45 }}
          dpr={[1, 2]}
          gl={{ alpha: true, antialias: true }}
        >
          <ambientLight intensity={0.7} />
          <pointLight position={[4, 4, 4]} intensity={1.2} color="#ffffff" />
          <pointLight position={[-4, -2, -4]} intensity={0.5} color={C.gold} />
          <OrbCore loading={loading} unread={unread} />
        </Canvas>
      </div>
    </Suspense>
  </WebGLBoundary>
);

export default AIOrb;

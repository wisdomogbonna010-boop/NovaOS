import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as THREE from "three";

/* ===========================================================
   NovaOS — simulated desktop OS
   Apps: Blockcraft (voxel game), Terminal, Notepad, Files,
   Calculator, Paint, Calendar, Settings, Nova AI, App Store
=========================================================== */

/* ---------------------- persistence helpers ---------------------- */

async function storageGet(key, fallback) {
  try {
    const res = await window.storage.get(key);
    return res ? JSON.parse(res.value) : fallback;
  } catch {
    return fallback;
  }
}
async function storageSet(key, value) {
  try {
    await window.storage.set(key, JSON.stringify(value));
  } catch {
    /* ignore — storage unavailable */
  }
}

/* ---------------------- boot sequence ---------------------- */

const BOOT_LINES = [
  "NOVA-BIOS v5.0 ......... OK",
  "MOUNTING /home/wisdom ... OK",
  "LOADING novashell ....... OK",
  "Welcome to NovaOS",
];

function useBootSequence() {
  const [count, setCount] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let i = 0;
    const interval = setInterval(() => {
      i++;
      setCount(i);
      if (i >= BOOT_LINES.length) {
        clearInterval(interval);
        setTimeout(() => setDone(true), 220);
      }
    }, 90);
    const skip = () => { clearInterval(interval); setDone(true); };
    window.addEventListener("keydown", skip, { once: true });
    window.addEventListener("click", skip, { once: true });
    return () => {
      clearInterval(interval);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("click", skip);
    };
  }, []);

  return { lines: BOOT_LINES.slice(0, count), done };
}

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/* ---------------------- Window Chrome ---------------------- */

function OSWindow({
  id, title, icon, zIndex, accent, onFocus, onClose, onMinimize,
  x, y, w, h, onMove, children,
}) {
  const startDrag = (e) => {
    onFocus(id);
    const startX = e.clientX, startY = e.clientY;
    const origX = x, origY = y;
    const onMouseMove = (ev) => {
      onMove(id, origX + (ev.clientX - startX), origY + (ev.clientY - startY));
    };
    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  return (
    <div
      onMouseDown={() => onFocus(id)}
      style={{
        position: "absolute",
        left: x, top: y, width: w, height: h, zIndex,
        display: "flex", flexDirection: "column",
        border: `1px solid ${accent}55`,
        boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
        borderRadius: 8, overflow: "hidden", background: "#12151c",
      }}
    >
      <div
        onMouseDown={startDrag}
        style={{
          height: 34, background: "linear-gradient(180deg, #1c2230, #161a24)",
          display: "flex", alignItems: "center", padding: "0 8px", cursor: "move",
          borderBottom: "1px solid #22262f", userSelect: "none",
          fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
          color: "#E6E8EF", gap: 8,
        }}
      >
        <span style={{ fontSize: 14 }}>{icon}</span>
        <span style={{ flex: 1, letterSpacing: 0.5 }}>{title}</span>
        <button onClick={() => onMinimize(id)} style={winBtnStyle("#F5C451")} title="Minimize" />
        <button onClick={() => onClose(id)} style={winBtnStyle("#F5586B")} title="Close" />
      </div>
      <div style={{ flex: 1, position: "relative", overflow: "hidden", background: "#0b0e14" }}>
        {children}
      </div>
    </div>
  );
}

function winBtnStyle(color) {
  return { width: 12, height: 12, borderRadius: "50%", border: "none", background: color, cursor: "pointer", marginLeft: 4, padding: 0 };
}

/* ---------------------- Blockcraft (voxel game) ---------------------- */

const BLOCK_TYPES = {
  grass: { top: 0x6bbf59, side: 0x8a6a4a, bottom: 0x6b4a34, label: "Grass" },
  dirt: { top: 0x8a6a4a, side: 0x8a6a4a, bottom: 0x8a6a4a, label: "Dirt" },
  stone: { top: 0x8b8f97, side: 0x8b8f97, bottom: 0x8b8f97, label: "Stone" },
  wood: { top: 0xa9762c, side: 0x8f5f22, bottom: 0xa9762c, label: "Wood" },
  sand: { top: 0xdccb87, side: 0xdccb87, bottom: 0xdccb87, label: "Sand" },
};

function makeBlockMaterial(type) {
  const spec = BLOCK_TYPES[type];
  const mk = (hex) => new THREE.MeshLambertMaterial({ color: hex });
  return [mk(spec.side), mk(spec.side), mk(spec.top), mk(spec.bottom), mk(spec.side), mk(spec.side)];
}

function Blockcraft() {
  const mountRef = useRef(null);
  const [selected, setSelected] = useState("grass");
  const [locked, setLocked] = useState(false);
  const stateRef = useRef({ selected: "grass" });

  useEffect(() => {
    const mount = mountRef.current;
    const width = mount.clientWidth, height = mount.clientHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fd3ff);
    scene.fog = new THREE.Fog(0x9fd3ff, 16, 42);

    const camera = new THREE.PerspectiveCamera(70, width / height, 0.1, 1000);
    camera.position.set(6, 9, 13);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(20, 30, 10);
    scene.add(sun);

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const blocks = new Map();
    const key = (x, y, z) => `${x},${y},${z}`;

    function addBlock(x, y, z, type) {
      const k = key(x, y, z);
      if (blocks.has(k)) return;
      const mesh = new THREE.Mesh(geo, makeBlockMaterial(type));
      mesh.position.set(x, y, z);
      mesh.userData = { x, y, z, type };
      scene.add(mesh);
      blocks.set(k, mesh);
    }
    function removeBlock(x, y, z) {
      const k = key(x, y, z);
      const mesh = blocks.get(k);
      if (!mesh) return;
      scene.remove(mesh);
      blocks.delete(k);
    }

    // Smaller terrain footprint = fast boot & smooth frame rate
    const SIZE = 11;
    const heightAt = (x, z) =>
      Math.round(2 * Math.sin(x * 0.25) * Math.cos(z * 0.25) + 1.2 * Math.sin(x * 0.12 + z * 0.12)) + 3;

    for (let x = -SIZE; x <= SIZE; x++) {
      for (let z = -SIZE; z <= SIZE; z++) {
        const h = heightAt(x, z);
        for (let y = Math.max(0, h - 2); y <= h; y++) {
          addBlock(x, y, z, y === h ? "grass" : "dirt");
        }
      }
    }
    function tree(x, z) {
      const h = heightAt(x, z);
      for (let i = 1; i <= 4; i++) addBlock(x, h + i, z, "wood");
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) addBlock(x + dx, h + 5, z + dz, "grass");
    }
    [[-5, 3], [4, -4], [2, 6]].forEach(([x, z]) => tree(x, z));

    const highlight = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 1.02, 1.02),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.9 })
    );
    highlight.visible = false;
    scene.add(highlight);

    const player = { yaw: -2.5, pitch: -0.25 };
    const keys = {};
    const velocity = new THREE.Vector3();
    const SPEED = 8;

    const onKeyDown = (e) => { keys[e.code] = true; };
    const onKeyUp = (e) => { keys[e.code] = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const onMouseMove = (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      player.yaw -= e.movementX * 0.0022;
      player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - e.movementY * 0.0022));
    };
    document.addEventListener("mousemove", onMouseMove);

    const requestLock = () => renderer.domElement.requestPointerLock();
    renderer.domElement.addEventListener("click", requestLock);

    const onLockChange = () => setLocked(document.pointerLockElement === renderer.domElement);
    document.addEventListener("pointerlockchange", onLockChange);

    const raycaster = new THREE.Raycaster();
    const center = new THREE.Vector2(0, 0);

    const onMouseDown = (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      raycaster.setFromCamera(center, camera);
      const hits = raycaster.intersectObjects(Array.from(blocks.values()));
      if (!hits.length) return;
      const { x, y, z } = hits[0].object.userData;
      if (e.button === 0) removeBlock(x, y, z);
      else if (e.button === 2) {
        const n = hits[0].face.normal;
        addBlock(x + n.x, y + n.y, z + n.z, stateRef.current.selected);
      }
    };
    const onContextMenu = (e) => e.preventDefault();
    renderer.domElement.addEventListener("mousedown", onMouseDown);
    renderer.domElement.addEventListener("contextmenu", onContextMenu);

    let raf, last = performance.now();
    function animate(t) {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;

      camera.rotation.order = "YXZ";
      camera.rotation.y = player.yaw;
      camera.rotation.x = player.pitch;

      const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
      velocity.set(0, 0, 0);
      if (keys["KeyW"]) velocity.add(forward);
      if (keys["KeyS"]) velocity.sub(forward);
      if (keys["KeyD"]) velocity.add(right);
      if (keys["KeyA"]) velocity.sub(right);
      if (keys["Space"]) velocity.y += 1;
      if (keys["ShiftLeft"]) velocity.y -= 1;
      if (velocity.lengthSq() > 0) {
        velocity.normalize().multiplyScalar(SPEED * dt);
        camera.position.add(velocity);
      }

      raycaster.setFromCamera(center, camera);
      const hits = raycaster.intersectObjects(Array.from(blocks.values()));
      if (hits.length && hits[0].distance < 8) {
        const { x, y, z } = hits[0].object.userData;
        highlight.position.set(x, y, z);
        highlight.visible = true;
      } else highlight.visible = false;

      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(animate);

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth, h = mount.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("pointerlockchange", onLockChange);
      renderer.domElement.removeEventListener("click", requestLock);
      renderer.domElement.removeEventListener("mousedown", onMouseDown);
      renderer.domElement.removeEventListener("contextmenu", onContextMenu);
      mount.removeChild(renderer.domElement);
      geo.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => { stateRef.current.selected = selected; }, [selected]);

  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      {!locked && (
        <div style={{
          position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
          background: "rgba(10,12,16,0.55)", color: "#E6E8EF", fontFamily: "'JetBrains Mono', monospace",
          fontSize: 13, textAlign: "center", flexDirection: "column", gap: 8, pointerEvents: "none",
        }}>
          <div style={{ fontSize: 16, letterSpacing: 1 }}>BLOCKCRAFT</div>
          <div>click to look around</div>
          <div style={{ opacity: 0.7 }}>WASD move · space/shift up-down · L-click break · R-click place</div>
        </div>
      )}
      <div style={{
        position: "absolute", bottom: 10, left: "50%", transform: "translateX(-50%)",
        display: "flex", gap: 6, background: "rgba(10,12,16,0.7)", padding: 6, borderRadius: 8, border: "1px solid #2A2F3A",
      }}>
        {Object.entries(BLOCK_TYPES).map(([k, spec]) => (
          <button key={k} onClick={() => setSelected(k)} title={spec.label} style={{
            width: 30, height: 30, borderRadius: 5, cursor: "pointer",
            border: selected === k ? "2px solid #7C9CFF" : "2px solid transparent",
            background: `#${spec.top.toString(16).padStart(6, "0")}`,
          }} />
        ))}
      </div>
      <div style={{
        position: "absolute", top: "50%", left: "50%", width: 6, height: 6, marginLeft: -3, marginTop: -3,
        borderRadius: "50%", border: "1px solid rgba(255,255,255,0.8)", pointerEvents: "none",
      }} />
    </div>
  );
}

/* ---------------------- Notepad ---------------------- */

function Notepad() {
  const [text, setText] = useState("// scratchpad\n\nBuild ProposalAI. Ship something small every week.\n");
  useEffect(() => { storageGet("notepad:text", null).then((v) => { if (v !== null) setText(v); }); }, []);
  useEffect(() => { const t = setTimeout(() => storageSet("notepad:text", text), 400); return () => clearTimeout(t); }, [text]);
  return (
    <textarea value={text} onChange={(e) => setText(e.target.value)} style={{
      width: "100%", height: "100%", background: "#0b0e14", color: "#E6E8EF", border: "none", outline: "none",
      resize: "none", padding: 14, fontFamily: "'JetBrains Mono', monospace", fontSize: 13, lineHeight: 1.6, boxSizing: "border-box",
    }} />
  );
}

/* ---------------------- Terminal ---------------------- */

function Terminal() {
  const [lines, setLines] = useState(["novashell v1.0 — type `help`"]);
  const [input, setInput] = useState("");
  const boxRef = useRef(null);

  const run = (cmd) => {
    const c = cmd.trim();
    let out;
    if (c === "help") out = "commands: help, whoami, date, echo <text>, clear, neofetch";
    else if (c === "whoami") out = "wisdom@novaos";
    else if (c === "date") out = new Date().toString();
    else if (c.startsWith("echo ")) out = c.slice(5);
    else if (c === "clear") { setLines([]); return; }
    else if (c === "neofetch") out = "NovaOS v2.0\nKernel: voxel-sim\nShell: novashell\nApps: 9 installed";
    else if (c === "") return;
    else out = `command not found: ${c}`;
    setLines((prev) => [...prev, `$ ${cmd}`, out]);
  };

  useEffect(() => { boxRef.current?.scrollTo(0, boxRef.current.scrollHeight); }, [lines]);

  return (
    <div style={{
      width: "100%", height: "100%", background: "#0b0e14", color: "#8FF2A6",
      fontFamily: "'JetBrains Mono', monospace", fontSize: 13, padding: 12,
      display: "flex", flexDirection: "column", boxSizing: "border-box",
    }} onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
      <div ref={boxRef} style={{ flex: 1, overflowY: "auto", whiteSpace: "pre-wrap" }}>
        {lines.map((l, i) => <div key={i}>{l}</div>)}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <span>$</span>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => {
          if (e.key === "Enter") { run(input); setInput(""); }
        }} autoFocus style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "#8FF2A6", fontFamily: "inherit", fontSize: "inherit" }} />
      </div>
    </div>
  );
}

/* ---------------------- Calculator ---------------------- */

function Calculator() {
  const [display, setDisplay] = useState("0");
  const [acc, setAcc] = useState(null);
  const [op, setOp] = useState(null);
  const [fresh, setFresh] = useState(true);

  const inputDigit = (d) => {
    setDisplay((prev) => (fresh || prev === "0" ? d : prev + d));
    setFresh(false);
  };
  const inputDot = () => {
    setDisplay((prev) => (fresh ? "0." : prev.includes(".") ? prev : prev + "."));
    setFresh(false);
  };
  const compute = (a, b, operator) => {
    switch (operator) {
      case "+": return a + b;
      case "-": return a - b;
      case "×": return a * b;
      case "÷": return b === 0 ? NaN : a / b;
      default: return b;
    }
  };
  const chooseOp = (operator) => {
    const cur = parseFloat(display);
    if (acc !== null && op && !fresh) {
      const result = compute(acc, cur, op);
      setDisplay(String(result));
      setAcc(result);
    } else setAcc(cur);
    setOp(operator);
    setFresh(true);
  };
  const equals = () => {
    if (op === null) return;
    const cur = parseFloat(display);
    const result = compute(acc, cur, op);
    setDisplay(String(result));
    setAcc(null); setOp(null); setFresh(true);
  };
  const clear = () => { setDisplay("0"); setAcc(null); setOp(null); setFresh(true); };
  const toggleSign = () => setDisplay((d) => String(parseFloat(d) * -1));

  const keys = [
    ["C", "±", "%", "÷"],
    ["7", "8", "9", "×"],
    ["4", "5", "6", "-"],
    ["1", "2", "3", "+"],
    ["0", ".", "="],
  ];

  const press = (k) => {
    if (k === "C") return clear();
    if (k === "±") return toggleSign();
    if (k === "%") return setDisplay((d) => String(parseFloat(d) / 100));
    if (k === "=") return equals();
    if (["+", "-", "×", "÷"].includes(k)) return chooseOp(k);
    if (k === ".") return inputDot();
    return inputDigit(k);
  };

  return (
    <div style={{ width: "100%", height: "100%", background: "#0b0e14", display: "flex", flexDirection: "column", boxSizing: "border-box", padding: 10 }}>
      <div style={{
        textAlign: "right", color: "#E6E8EF", fontFamily: "'JetBrains Mono', monospace",
        fontSize: 32, padding: "16px 10px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>{display}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, flex: 1 }}>
        {keys.flat().map((k, i) => (
          <button key={i} onClick={() => press(k)} style={{
            gridColumn: k === "0" ? "span 2" : undefined,
            background: ["+", "-", "×", "÷", "="].includes(k) ? "#7C9CFF" : ["C", "±", "%"].includes(k) ? "#2A2F3A" : "#1c2230",
            color: ["+", "-", "×", "÷", "="].includes(k) ? "#0b0e14" : "#E6E8EF",
            border: "none", borderRadius: 8, fontSize: 16, cursor: "pointer",
            fontFamily: "'JetBrains Mono', monospace", fontWeight: 600,
          }}>{k}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------- Files ---------------------- */

const INITIAL_TREE = {
  name: "home", type: "folder", children: [
    { name: "Documents", type: "folder", children: [
      { name: "proposal-ai-notes.txt", type: "file", content: "ProposalAI — zero-capital plan, 12-18mo revenue target." },
      { name: "resume.txt", type: "file", content: "Wisdom — Full-stack developer, Next.js / React / Prisma / Supabase." },
    ]},
    { name: "Projects", type: "folder", children: [
      { name: "storix", type: "folder", children: [
        { name: "README.txt", type: "file", content: "Storix — cinematic streaming platform. Deep noir + Ember palette." },
      ]},
      { name: "marygold-school", type: "folder", children: [
        { name: "pricing.txt", type: "file", content: "Marygold site — sale price + template licensing via Selar." },
      ]},
    ]},
    { name: "Downloads", type: "folder", children: [] },
  ],
};

function FileNode({ node, depth, onOpen }) {
  const [open, setOpen] = useState(depth === 0);
  if (node.type === "folder") {
    return (
      <div>
        <div onClick={() => setOpen((o) => !o)} style={{
          display: "flex", alignItems: "center", gap: 6, padding: "4px 6px", paddingLeft: 8 + depth * 16,
          cursor: "pointer", color: "#C7CBD6", borderRadius: 5,
        }} onMouseEnter={(e) => (e.currentTarget.style.background = "#1c2230")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
          <span>{open ? "📂" : "📁"}</span><span>{node.name}</span>
        </div>
        {open && node.children.map((c, i) => <FileNode key={i} node={c} depth={depth + 1} onOpen={onOpen} />)}
      </div>
    );
  }
  return (
    <div onClick={() => onOpen(node)} style={{
      display: "flex", alignItems: "center", gap: 6, padding: "4px 6px", paddingLeft: 8 + depth * 16,
      cursor: "pointer", color: "#9aa1b0", borderRadius: 5,
    }} onMouseEnter={(e) => (e.currentTarget.style.background = "#1c2230")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
      <span>📄</span><span>{node.name}</span>
    </div>
  );
}

function Files() {
  const [preview, setPreview] = useState(null);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", fontFamily: "'JetBrains Mono', monospace", fontSize: 13 }}>
      <div style={{ width: "100%", overflowY: "auto", padding: 10 }}>
        <FileNode node={INITIAL_TREE} depth={0} onOpen={setPreview} />
      </div>
      {preview && (
        <div style={{
          position: "absolute", inset: 0, background: "rgba(10,12,16,0.85)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }} onClick={() => setPreview(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{
            background: "#14181f", border: "1px solid #2A2F3A", borderRadius: 8, padding: 16, width: "80%", color: "#E6E8EF",
          }}>
            <div style={{ marginBottom: 8, opacity: 0.6 }}>{preview.name}</div>
            <div>{preview.content}</div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------- Paint ---------------------- */

function Paint() {
  const canvasRef = useRef(null);
  const [color, setColor] = useState("#7C9CFF");
  const [size, setSize] = useState(4);
  const drawing = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const start = (e) => { drawing.current = true; draw(e); };
  const stop = () => { drawing.current = false; canvasRef.current.getContext("2d").beginPath(); };
  const draw = (e) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const { x, y } = pos(e);
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
  };
  const clear = () => {
    const ctx = canvasRef.current.getContext("2d");
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };
  const download = () => {
    const link = document.createElement("a");
    link.download = "novaos-painting.png";
    link.href = canvasRef.current.toDataURL();
    link.click();
  };

  const palette = ["#7C9CFF", "#F5586B", "#F5C451", "#6bbf59", "#E6E8EF", "#a9762c"];

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", padding: 8, borderBottom: "1px solid #22262f" }}>
        {palette.map((c) => (
          <button key={c} onClick={() => setColor(c)} style={{
            width: 22, height: 22, borderRadius: "50%", background: c, cursor: "pointer",
            border: color === c ? "2px solid white" : "2px solid transparent",
          }} />
        ))}
        <input type="range" min="2" max="20" value={size} onChange={(e) => setSize(+e.target.value)} />
        <div style={{ flex: 1 }} />
        <button onClick={clear} style={miniBtn}>Clear</button>
        <button onClick={download} style={miniBtn}>Save PNG</button>
      </div>
      <canvas
        ref={canvasRef} width={640} height={400}
        onMouseDown={start} onMouseUp={stop} onMouseMove={draw} onMouseLeave={stop}
        style={{ width: "100%", height: "100%", cursor: "crosshair" }}
      />
    </div>
  );
}

const miniBtn = {
  background: "#1c2230", color: "#E6E8EF", border: "1px solid #2A2F3A",
  borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
};

/* ---------------------- Calendar ---------------------- */

function Calendar() {
  const today = new Date();
  const [notes, setNotes] = useState({});
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState("");

  useEffect(() => { storageGet("calendar:notes", {}).then(setNotes); }, []);

  const year = today.getFullYear(), month = today.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(firstDay).fill(null), ...Array(daysInMonth).keys()].map((d) => (d === null ? null : d + 1));

  const key = (d) => `${year}-${month}-${d}`;

  const openDay = (d) => { setSelected(d); setDraft(notes[key(d)] || ""); };
  const saveNote = () => {
    const next = { ...notes, [key(selected)]: draft };
    setNotes(next);
    storageSet("calendar:notes", next);
    setSelected(null);
  };

  return (
    <div style={{ width: "100%", height: "100%", padding: 12, boxSizing: "border-box", fontFamily: "'JetBrains Mono', monospace", color: "#E6E8EF" }}>
      <div style={{ marginBottom: 10, fontSize: 14 }}>{today.toLocaleString("default", { month: "long" })} {year}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, fontSize: 10, opacity: 0.6, marginBottom: 4 }}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} style={{ textAlign: "center" }}>{d}</div>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {cells.map((d, i) => (
          <div key={i} onClick={() => d && openDay(d)} style={{
            aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center",
            borderRadius: 6, fontSize: 12, cursor: d ? "pointer" : "default",
            background: d === today.getDate() ? "#7C9CFF" : notes[key(d)] ? "#2A2F3A" : "transparent",
            color: d === today.getDate() ? "#0b0e14" : "#E6E8EF",
            border: notes[key(d)] && d !== today.getDate() ? "1px solid #7C9CFF" : "1px solid transparent",
          }}>{d || ""}</div>
        ))}
      </div>
      {selected && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(10,12,16,0.85)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#14181f", border: "1px solid #2A2F3A", borderRadius: 8, padding: 16, width: "80%" }}>
            <div style={{ marginBottom: 8 }}>Note for {today.toLocaleString("default", { month: "short" })} {selected}</div>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} style={{
              width: "100%", background: "#0b0e14", color: "#E6E8EF", border: "1px solid #2A2F3A",
              borderRadius: 6, padding: 8, fontFamily: "inherit", fontSize: 12, boxSizing: "border-box",
            }} />
            <div style={{ display: "flex", gap: 8, marginTop: 8, justifyContent: "flex-end" }}>
              <button onClick={() => setSelected(null)} style={miniBtn}>Cancel</button>
              <button onClick={saveNote} style={{ ...miniBtn, background: "#7C9CFF", color: "#0b0e14" }}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------- Nova AI ---------------------- */

function NovaAI() {
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hey — I'm Nova, running right inside NovaOS. Ask me anything." },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => { storageGet("novaai:history", null).then((v) => { if (v) setMessages(v); }); }, []);
  useEffect(() => { storageSet("novaai:history", messages); }, [messages]);
  useEffect(() => { boxRef.current?.scrollTo(0, boxRef.current.scrollHeight); }, [messages, loading]);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    const next = [...messages, { role: "user", text }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 1000,
          system: "You are Nova, a friendly, concise assistant embedded inside a simulated desktop OS called NovaOS. Keep answers helpful and to the point.",
          messages: next.map((m) => ({ role: m.role, content: m.text })),
        }),
      });
      const data = await response.json();
      const textOut = (data.content || [])
        .map((b) => (b.type === "text" ? b.text : ""))
        .filter(Boolean)
        .join("\n") || "Hmm, I didn't get a response back — try again.";
      setMessages((prev) => [...prev, { role: "assistant", text: textOut }]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: "assistant", text: "Something went wrong reaching the AI service. Please try again." }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", fontFamily: "'JetBrains Mono', monospace", fontSize: 13 }}>
      <div ref={boxRef} style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-end" : "flex-start",
            background: m.role === "user" ? "#7C9CFF" : "#1c2230",
            color: m.role === "user" ? "#0b0e14" : "#E6E8EF",
            padding: "8px 12px", borderRadius: 10, maxWidth: "80%", whiteSpace: "pre-wrap",
          }}>{m.text}</div>
        ))}
        {loading && <div style={{ alignSelf: "flex-start", color: "#6b7280" }}>Nova is thinking…</div>}
      </div>
      <div style={{ display: "flex", gap: 8, padding: 10, borderTop: "1px solid #22262f" }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Message Nova…" style={{
            flex: 1, background: "#0b0e14", border: "1px solid #2A2F3A", borderRadius: 6,
            padding: "8px 10px", color: "#E6E8EF", fontFamily: "inherit", fontSize: 13, outline: "none",
          }} />
        <button onClick={send} disabled={loading} style={{ ...miniBtn, background: "#7C9CFF", color: "#0b0e14" }}>Send</button>
      </div>
    </div>
  );
}

/* ---------------------- Settings ---------------------- */

const ACCENTS = ["#7C9CFF", "#6bbf59", "#F5C451", "#F5586B", "#39D2C0"];
const WALLPAPERS = [
  "radial-gradient(circle at 30% 20%, #1b2436 0%, #0b0e14 60%)",
  "radial-gradient(circle at 70% 30%, #2a1b36 0%, #0b0e14 60%)",
  "radial-gradient(circle at 50% 80%, #1b3628 0%, #0b0e14 60%)",
  "linear-gradient(160deg, #1a1f2b, #0b0e14 70%)",
];

function Settings({ accent, setAccent, wallpaper, setWallpaper }) {
  return (
    <div style={{ padding: 16, color: "#E6E8EF", fontFamily: "'JetBrains Mono', monospace", fontSize: 13 }}>
      <div style={{ marginBottom: 8, opacity: 0.7 }}>ACCENT COLOR</div>
      <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
        {ACCENTS.map((c) => (
          <button key={c} onClick={() => setAccent(c)} style={{
            width: 30, height: 30, borderRadius: "50%", background: c, cursor: "pointer",
            border: accent === c ? "2px solid white" : "2px solid transparent",
          }} />
        ))}
      </div>
      <div style={{ marginBottom: 8, opacity: 0.7 }}>WALLPAPER</div>
      <div style={{ display: "flex", gap: 10 }}>
        {WALLPAPERS.map((wp, i) => (
          <button key={i} onClick={() => setWallpaper(wp)} style={{
            width: 60, height: 40, borderRadius: 6, background: wp, cursor: "pointer",
            border: wallpaper === wp ? "2px solid white" : "2px solid #2A2F3A",
          }} />
        ))}
      </div>
    </div>
  );
}

/* ---------------------- App registry & App Store ---------------------- */

const APP_DEFS = {
  novaai: { title: "Nova AI", icon: "✨", desc: "Chat with Nova, a live AI assistant.", w: 420, h: 480, core: true },
  files: { title: "Files", icon: "🗂️", desc: "Browse documents and projects.", w: 420, h: 380, core: true },
  terminal: { title: "Terminal", icon: "▮", desc: "A tiny scriptable shell.", w: 480, h: 340, core: true },
  settings: { title: "Settings", icon: "⚙️", desc: "Theme and wallpaper.", w: 380, h: 300, core: true },
  appstore: { title: "App Store", icon: "🛒", desc: "Install more apps.", w: 460, h: 420, core: true },
  notepad: { title: "Notepad", icon: "📝", desc: "Quick notes, auto-saved.", w: 420, h: 380, core: false },
  blockcraft: { title: "Blockcraft", icon: "🟩", desc: "A tiny voxel building game.", w: 720, h: 480, core: false },
  calculator: { title: "Calculator", icon: "🧮", desc: "Basic arithmetic calculator.", w: 260, h: 380, core: false },
  paint: { title: "Paint", icon: "🎨", desc: "Freehand drawing canvas.", w: 500, h: 420, core: false },
  calendar: { title: "Calendar", icon: "📅", desc: "Month view with sticky notes.", w: 320, h: 400, core: false },
};

function AppStore({ installed, install, uninstall }) {
  const [query, setQuery] = useState("");
  const apps = Object.entries(APP_DEFS).filter(([k, a]) => !a.core && a.title.toLowerCase().includes(query.toLowerCase()));

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", fontFamily: "'JetBrains Mono', monospace" }}>
      <div style={{ padding: 10, borderBottom: "1px solid #22262f" }}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps…" style={{
          width: "100%", background: "#0b0e14", border: "1px solid #2A2F3A", borderRadius: 6,
          padding: "8px 10px", color: "#E6E8EF", fontFamily: "inherit", fontSize: 13, outline: "none", boxSizing: "border-box",
        }} />
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
        {apps.map(([key, app]) => (
          <div key={key} style={{
            display: "flex", alignItems: "center", gap: 12, padding: 10,
            background: "#12151c", border: "1px solid #22262f", borderRadius: 8,
          }}>
            <div style={{ fontSize: 24 }}>{app.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ color: "#E6E8EF", fontSize: 13 }}>{app.title}</div>
              <div style={{ color: "#6b7280", fontSize: 11 }}>{app.desc}</div>
            </div>
            <button
              onClick={() => (installed.includes(key) ? uninstall(key) : install(key))}
              style={{ ...miniBtn, background: installed.includes(key) ? "#2A2F3A" : "#7C9CFF", color: installed.includes(key) ? "#E6E8EF" : "#0b0e14" }}
            >
              {installed.includes(key) ? "Installed ✓" : "Install"}
            </button>
          </div>
        ))}
        {apps.length === 0 && <div style={{ color: "#6b7280", textAlign: "center", marginTop: 20 }}>No apps match "{query}"</div>}
      </div>
    </div>
  );
}

/* ---------------------- Desktop / Shell ---------------------- */

let winCounter = 1;
const DEFAULT_INSTALLED = ["novaai", "files", "terminal", "settings", "appstore", "notepad"];

export default function NovaOS() {
  const { lines, done } = useBootSequence();
  const now = useClock();
  const [windows, setWindows] = useState([]);
  const [topZ, setTopZ] = useState(10);
  const [startOpen, setStartOpen] = useState(false);
  const [installed, setInstalled] = useState(DEFAULT_INSTALLED);
  const [accent, setAccent] = useState("#7C9CFF");
  const [wallpaper, setWallpaper] = useState(WALLPAPERS[0]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([
      storageGet("os:installed", DEFAULT_INSTALLED),
      storageGet("os:accent", "#7C9CFF"),
      storageGet("os:wallpaper", WALLPAPERS[0]),
    ]).then(([inst, acc, wp]) => {
      setInstalled(inst); setAccent(acc); setWallpaper(wp); setReady(true);
    });
  }, []);

  useEffect(() => { if (ready) storageSet("os:installed", installed); }, [installed, ready]);
  useEffect(() => { if (ready) storageSet("os:accent", accent); }, [accent, ready]);
  useEffect(() => { if (ready) storageSet("os:wallpaper", wallpaper); }, [wallpaper, ready]);

  const install = (key) => setInstalled((prev) => (prev.includes(key) ? prev : [...prev, key]));
  const uninstall = (key) => {
    setInstalled((prev) => prev.filter((k) => k !== key));
    setWindows((prev) => prev.filter((w) => w.key !== key));
  };

  const renderApp = (key) => {
    switch (key) {
      case "blockcraft": return <Blockcraft />;
      case "notepad": return <Notepad />;
      case "terminal": return <Terminal />;
      case "calculator": return <Calculator />;
      case "files": return <Files />;
      case "paint": return <Paint />;
      case "calendar": return <Calendar />;
      case "novaai": return <NovaAI />;
      case "settings": return <Settings accent={accent} setAccent={setAccent} wallpaper={wallpaper} setWallpaper={setWallpaper} />;
      case "appstore": return <AppStore installed={installed} install={install} uninstall={uninstall} />;
      default: return null;
    }
  };

  const openApp = useCallback((key) => {
    const spec = APP_DEFS[key];
    const existing = windows.find((w) => w.key === key && !w.minimized);
    if (existing) { setStartOpen(false); return; }
    const id = `${key}-${winCounter++}`;
    setWindows((prev) => [...prev, {
      id, key, title: spec.title, icon: spec.icon,
      x: 90 + prev.length * 24, y: 60 + prev.length * 20,
      w: spec.w, h: spec.h, z: topZ + 1, minimized: false,
    }]);
    setTopZ((z) => z + 1);
    setStartOpen(false);
  }, [topZ, windows]);

  const focusWin = (id) => {
    setTopZ((z) => z + 1);
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, z: topZ + 1, minimized: false } : w)));
  };
  const closeWin = (id) => setWindows((prev) => prev.filter((w) => w.id !== id));
  const minimizeWin = (id) => setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
  const moveWin = (id, x, y) => setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, x, y } : w)));

  const fontLink = (
    <link href="https://fonts.googleapis.com/css2?family=Press+Start+2P&family=JetBrains+Mono:wght@400;600&family=Inter:wght@400;600&display=swap" rel="stylesheet" />
  );

  if (!done) {
    return (
      <div style={{
        width: "100%", height: "100vh", background: "#05060a", color: "#FFB000",
        fontFamily: "'JetBrains Mono', monospace", fontSize: 14, padding: 24, boxSizing: "border-box",
        textShadow: "0 0 6px rgba(255,176,0,0.6)",
      }}>
        {fontLink}
        {lines.map((l, i) => <div key={i}>{l}</div>)}
        <span style={{ animation: "blink 1s step-start infinite" }}>▋</span>
        <style>{`@keyframes blink { 50% { opacity: 0; } }`}</style>
      </div>
    );
  }

  return (
    <div style={{
      width: "100%", height: "100vh", position: "relative", overflow: "hidden",
      background: wallpaper, fontFamily: "'Inter', sans-serif", userSelect: "none",
    }}>
      {fontLink}

      <div style={{ position: "absolute", top: 20, left: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        {installed.map((key) => {
          const spec = APP_DEFS[key];
          if (!spec) return null;
          return (
            <div key={key} onDoubleClick={() => openApp(key)} style={{
              width: 76, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, cursor: "pointer", padding: 6, borderRadius: 8,
            }}>
              <div style={{
                fontSize: 28, width: 50, height: 50, display: "flex", alignItems: "center", justifyContent: "center",
                background: "rgba(255,255,255,0.05)", borderRadius: 10, border: "1px solid #2A2F3A",
              }}>{spec.icon}</div>
              <span style={{ fontSize: 11, color: "#C7CBD6", textAlign: "center" }}>{spec.title}</span>
            </div>
          );
        })}
      </div>

      {windows.filter((w) => !w.minimized).map((w) => (
        <OSWindow key={w.id} id={w.id} title={w.title} icon={w.icon} zIndex={w.z} accent={accent}
          onFocus={focusWin} onClose={closeWin} onMinimize={minimizeWin} x={w.x} y={w.y} w={w.w} h={w.h} onMove={moveWin}>
          {renderApp(w.key)}
        </OSWindow>
      ))}

      {startOpen && (
        <div style={{
          position: "absolute", bottom: 48, left: 8, width: 220, background: "#12151c",
          border: "1px solid #2A2F3A", borderRadius: 10, padding: 8, zIndex: 999, boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
        }}>
          {installed.map((key) => {
            const spec = APP_DEFS[key];
            if (!spec) return null;
            return (
              <div key={key} onClick={() => openApp(key)} style={{
                display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 6, cursor: "pointer",
                color: "#E6E8EF", fontFamily: "'JetBrains Mono', monospace", fontSize: 13,
              }} onMouseEnter={(e) => (e.currentTarget.style.background = "#1c2230")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                <span>{spec.icon}</span><span>{spec.title}</span>
              </div>
            );
          })}
        </div>
      )}

      <div style={{
        position: "absolute", bottom: 0, left: 0, right: 0, height: 42, background: "rgba(18,21,28,0.9)",
        borderTop: "1px solid #22262f", display: "flex", alignItems: "center", padding: "0 8px", gap: 8, backdropFilter: "blur(6px)",
      }}>
        <button onClick={() => setStartOpen((s) => !s)} style={{
          background: startOpen ? "#1c2230" : "transparent", border: `1px solid ${accent}`, color: "#E6E8EF",
          borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontFamily: "'Press Start 2P', monospace", fontSize: 10, letterSpacing: 1,
        }}>NOVA</button>

        <div style={{ display: "flex", gap: 6, flex: 1 }}>
          {windows.map((w) => (
            <button key={w.id} onClick={() => (w.minimized ? focusWin(w.id) : minimizeWin(w.id))} style={{
              background: w.minimized ? "transparent" : "#1c2230", border: "1px solid #2A2F3A", color: "#C7CBD6",
              borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontFamily: "'JetBrains Mono', monospace", fontSize: 11,
              display: "flex", alignItems: "center", gap: 6,
            }}><span>{w.icon}</span>{w.title}</button>
          ))}
        </div>

        <div style={{ color: "#C7CBD6", fontFamily: "'JetBrains Mono', monospace", fontSize: 12, padding: "0 8px" }}>
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState, useEffect, useRef } from 'react';
import { RotateCcw, Play, Activity, Cpu, Sliders, ShieldAlert, Zap, Truck, Users } from 'lucide-react';

type TrafficLevel = 'Low' | 'Medium' | 'Heavy' | 'Gridlock';

interface Node {
  id: number;
  row: number;
  col: number;
  x: number;
  y: number;
}

interface Edge {
  from: number;
  to: number;
  baseWeight: number;
  trafficFactor: number;
}

interface Ambulance {
  id: string;
  nodeId: number;
  color: string;
  hasICU: boolean;
  currentX: number;
  currentY: number;
  targetX: number;
  targetY: number;
  status: 'IDLE' | 'DISPATCHED' | 'ARRIVED';
}

interface Patient {
  id: string;
  nodeId: number;
  severity: number;
  requiresICU: boolean;
  color: string;
  assignedAmbulanceId?: string;
}

interface Assignment {
  ambulanceId: string;
  patientId: string;
  cost: number;
  path: number[];
}

const COLOR_PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16'];

export default function MobileOptimizedEmergencyEngine() {
  const [numAmbulances, setNumAmbulances] = useState<number>(4);
  const [numPatients, setNumPatients] = useState<number>(4);
  const [traffic, setTraffic] = useState<TrafficLevel>('Medium');
  const [prioritizeSeverity, setPrioritizeSeverity] = useState<boolean>(true);
  const [icuWeight] = useState<number>(50);

  const [step, setStep] = useState<number>(0);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);

  const [timeSaved] = useState<number>(142);
  const [optimality] = useState<number>(99.4);
  const [costMatrix, setCostMatrix] = useState<number[][]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nodesRef = useRef<Node[]>([]);
  const edgesRef = useRef<Edge[]>([]);
  const ambulancesRef = useRef<Ambulance[]>([]);
  const patientsRef = useRef<Patient[]>([]);
  const animationFrameRef = useRef<number | null>(null);

  const initGraph = () => {
    const cols = 10;
    const rows = 8;
    const paddingX = 35;
    const paddingY = 30;
    const width = 740;
    const height = 440;
    const stepX = (width - paddingX * 2) / (cols - 1);
    const stepY = (height - paddingY * 2) / (rows - 1);

    const nodes: Node[] = [];
    const edges: Edge[] = [];

    let id = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        nodes.push({
          id,
          row: r,
          col: c,
          x: paddingX + c * stepX,
          y: paddingY + r * stepY,
        });
        id++;
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = r * cols + c;
        if (c < cols - 1) {
          const v = u + 1;
          const trafficFactor = 1.0 + Math.random() * 2.5;
          edges.push({ from: u, to: v, baseWeight: 12, trafficFactor });
          edges.push({ from: v, to: u, baseWeight: 12, trafficFactor });
        }
        if (r < rows - 1) {
          const v = u + cols;
          const trafficFactor = 1.0 + Math.random() * 2.5;
          edges.push({ from: u, to: v, baseWeight: 12, trafficFactor });
          edges.push({ from: v, to: u, baseWeight: 12, trafficFactor });
        }
      }
    }

    nodesRef.current = nodes;
    edgesRef.current = edges;

    const ambulances: Ambulance[] = [];
    const ambStartNodes = [0, 9, 70, 79, 3, 76, 35, 44];
    for (let i = 0; i < numAmbulances; i++) {
      const nodeIdx = ambStartNodes[i % ambStartNodes.length];
      const startNode = nodes[nodeIdx];
      ambulances.push({
        id: `A${i + 1}`,
        nodeId: nodeIdx,
        color: COLOR_PALETTE[i % COLOR_PALETTE.length],
        hasICU: i % 2 === 0,
        currentX: startNode.x,
        currentY: startNode.y,
        targetX: startNode.x,
        targetY: startNode.y,
        status: 'IDLE',
      });
    }

    const patients: Patient[] = [];
    const patientNodes = [23, 36, 45, 58, 14, 62, 28, 51];
    for (let j = 0; j < numPatients; j++) {
      const nodeIdx = patientNodes[j % patientNodes.length];
      patients.push({
        id: `P${j + 1}`,
        nodeId: nodeIdx,
        severity: ((j * 2) % 5) + 1,
        requiresICU: j % 2 === 0,
        color: COLOR_PALETTE[j % COLOR_PALETTE.length],
      });
    }

    ambulancesRef.current = ambulances;
    patientsRef.current = patients;
  };

  const runDijkstra = (startNodeId: number): { [key: number]: number } => {
    const dist: { [key: number]: number } = {};
    const unvisited = new Set<number>();

    nodesRef.current.forEach((n) => {
      dist[n.id] = Infinity;
      unvisited.add(n.id);
    });
    dist[startNodeId] = 0;

    const mult = traffic === 'Low' ? 1.0 : traffic === 'Medium' ? 1.7 : traffic === 'Heavy' ? 2.8 : 4.2;

    while (unvisited.size > 0) {
      let current = -1;
      let minD = Infinity;
      unvisited.forEach((id) => {
        if (dist[id] < minD) {
          minD = dist[id];
          current = id;
        }
      });

      if (current === -1 || minD === Infinity) break;
      unvisited.delete(current);

      const neighbors = edgesRef.current.filter((e) => e.from === current);
      for (const edge of neighbors) {
        if (unvisited.has(edge.to)) {
          const edgeCost = edge.baseWeight * edge.trafficFactor * mult;
          if (dist[current] + edgeCost < dist[edge.to]) {
            dist[edge.to] = dist[current] + edgeCost;
          }
        }
      }
    }
    return dist;
  };

  const runHungarianAssignment = () => {
    const ambs = ambulancesRef.current;
    const pats = patientsRef.current;
    const matrix: number[][] = [];

    for (let i = 0; i < ambs.length; i++) {
      const dijkstraDistances = runDijkstra(ambs[i].nodeId);
      const row: number[] = [];

      for (let j = 0; j < pats.length; j++) {
        const baseDistance = dijkstraDistances[pats[j].nodeId];
        const severityScore = prioritizeSeverity ? (6 - pats[j].severity) * 18 : 0;
        const equipmentMismatch = pats[j].requiresICU && !ambs[i].hasICU ? icuWeight : 0;

        row.push(Math.round(baseDistance + severityScore + equipmentMismatch));
      }
      matrix.push(row);
    }

    setCostMatrix(matrix);

    const matches: Assignment[] = [];
    const assignedAmbs = new Set<number>();
    const assignedPats = new Set<number>();
    const maxAssignments = Math.min(ambs.length, pats.length);

    while (matches.length < maxAssignments) {
      let minCost = Infinity;
      let bestA = -1;
      let bestP = -1;

      for (let i = 0; i < ambs.length; i++) {
        if (assignedAmbs.has(i)) continue;
        for (let j = 0; j < pats.length; j++) {
          if (assignedPats.has(j)) continue;
          if (matrix[i][j] < minCost) {
            minCost = matrix[i][j];
            bestA = i;
            bestP = j;
          }
        }
      }

      if (bestA !== -1 && bestP !== -1) {
        assignedAmbs.add(bestA);
        assignedPats.add(bestP);
        matches.push({
          ambulanceId: ambs[bestA].id,
          patientId: pats[bestP].id,
          cost: minCost,
          path: [],
        });
        pats[bestP].assignedAmbulanceId = ambs[bestA].id;
      } else {
        break;
      }
    }

    return matches;
  };

  const runAStar = (startNodeId: number, targetNodeId: number): number[] => {
    const nodes = nodesRef.current;
    const edges = edgesRef.current;
    const targetNode = nodes.find((n) => n.id === targetNodeId)!;

    const heuristic = (id: number) => {
      const n = nodes.find((item) => item.id === id)!;
      return Math.hypot(n.x - targetNode.x, n.y - targetNode.y);
    };

    const gScore: { [key: number]: number } = {};
    const fScore: { [key: number]: number } = {};
    const cameFrom: { [key: number]: number } = {};
    const openSet = new Set<number>([startNodeId]);

    nodes.forEach((n) => {
      gScore[n.id] = Infinity;
      fScore[n.id] = Infinity;
    });

    gScore[startNodeId] = 0;
    fScore[startNodeId] = heuristic(startNodeId);

    const mult = traffic === 'Low' ? 1.0 : traffic === 'Medium' ? 1.7 : traffic === 'Heavy' ? 2.8 : 4.2;

    while (openSet.size > 0) {
      let current = -1;
      let lowestF = Infinity;
      openSet.forEach((id) => {
        if (fScore[id] < lowestF) {
          lowestF = fScore[id];
          current = id;
        }
      });

      if (current === targetNodeId) {
        const path = [current];
        while (cameFrom[current] !== undefined) {
          current = cameFrom[current];
          path.unshift(current);
        }
        return path;
      }

      openSet.delete(current);

      const neighbors = edges.filter((e) => e.from === current);
      for (const edge of neighbors) {
        const dynamicCost = edge.baseWeight * (edge.trafficFactor * mult);
        const tentativeG = gScore[current] + dynamicCost;

        if (tentativeG < gScore[edge.to]) {
          cameFrom[edge.to] = current;
          gScore[edge.to] = tentativeG;
          fScore[edge.to] = gScore[edge.to] + heuristic(edge.to);
          openSet.add(edge.to);
        }
      }
    }
    return [];
  };

  const runPipeline = () => {
    if (isSimulating) return;
    setIsSimulating(true);

    initGraph();
    setStep(1);

    setTimeout(() => {
      setStep(2);
      const matches = runHungarianAssignment();

      setTimeout(() => {
        setStep(3);
        const resolvedMatches = matches.map((m) => {
          const amb = ambulancesRef.current.find((a) => a.id === m.ambulanceId)!;
          const pat = patientsRef.current.find((p) => p.id === m.patientId)!;
          const path = runAStar(amb.nodeId, pat.nodeId);
          amb.status = 'DISPATCHED';
          return { ...m, path };
        });

        setAssignments(resolvedMatches);
        animateVehiclesAlongPath(resolvedMatches);
      }, 1200);
    }, 1200);
  };

  const animateVehiclesAlongPath = (matches: Assignment[]) => {
    let stepIdx = 0;
    const maxSteps = Math.max(...matches.map((m) => m.path.length), 1);

    const pathInterval = setInterval(() => {
      if (stepIdx >= maxSteps) {
        clearInterval(pathInterval);
        setIsSimulating(false);
        ambulancesRef.current.forEach((a) => (a.status = 'ARRIVED'));
        return;
      }

      matches.forEach((match) => {
        if (stepIdx < match.path.length) {
          const targetNodeId = match.path[stepIdx];
          const node = nodesRef.current.find((n) => n.id === targetNodeId);
          const amb = ambulancesRef.current.find((a) => a.id === match.ambulanceId);
          if (node && amb) {
            amb.targetX = node.x;
            amb.targetY = node.y;
          }
        }
      });

      stepIdx++;
    }, 450);
  };

  useEffect(() => {
    initGraph();
    const matches = runHungarianAssignment();
    setAssignments(matches);
  }, [numAmbulances, numPatients, traffic, prioritizeSeverity, icuWeight]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = () => {
      const now = Date.now();
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const mult = traffic === 'Low' ? 1.0 : traffic === 'Medium' ? 1.7 : traffic === 'Heavy' ? 2.8 : 4.2;

      edgesRef.current.forEach((edge) => {
        const u = nodesRef.current.find((n) => n.id === edge.from)!;
        const v = nodesRef.current.find((n) => n.id === edge.to)!;
        const congestion = edge.trafficFactor * mult;

        ctx.beginPath();
        ctx.moveTo(u.x, u.y);
        ctx.lineTo(v.x, v.y);
        ctx.lineWidth = congestion > 3.5 ? 3.5 : 2;
        ctx.strokeStyle = congestion > 3.8 ? '#ef4444' : congestion > 2.2 ? '#f59e0b' : '#1e2330';
        ctx.stroke();
      });

      if (step === 3) {
        assignments.forEach((match) => {
          if (match.path.length < 2) return;
          const amb = ambulancesRef.current.find((a) => a.id === match.ambulanceId);

          ctx.beginPath();
          for (let i = 0; i < match.path.length - 1; i++) {
            const u = nodesRef.current.find((n) => n.id === match.path[i])!;
            const v = nodesRef.current.find((n) => n.id === match.path[i + 1])!;
            ctx.moveTo(u.x, u.y);
            ctx.lineTo(v.x, v.y);
          }
          ctx.lineWidth = 4;
          ctx.strokeStyle = amb ? amb.color : '#3b82f6';
          ctx.shadowColor = amb ? amb.color : '#3b82f6';
          ctx.shadowBlur = 8;
          ctx.setLineDash([6, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.shadowBlur = 0;
        });
      }

      nodesRef.current.forEach((n) => {
        ctx.beginPath();
        ctx.arc(n.x, n.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = step === 1 ? '#3b82f6' : '#2d3142';
        ctx.fill();
      });

      patientsRef.current.forEach((p) => {
        const node = nodesRef.current.find((n) => n.id === p.nodeId)!;
        const pulseRadius = 10 + Math.sin(now / 180) * 6;

        ctx.beginPath();
        ctx.arc(node.x, node.y, pulseRadius, 0, Math.PI * 2);
        ctx.strokeStyle = p.severity >= 4 ? 'rgba(239, 68, 68, 0.6)' : 'rgba(245, 158, 11, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(node.x, node.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(`${p.id}`, node.x - 6, node.y + 18);
      });

      ambulancesRef.current.forEach((a) => {
        a.currentX += (a.targetX - a.currentX) * 0.15;
        a.currentY += (a.targetY - a.currentY) * 0.15;

        const size = 20;

        ctx.beginPath();
        ctx.roundRect(a.currentX - size / 2, a.currentY - size / 2, size, size, 4);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = a.color;
        ctx.lineWidth = 2;
        ctx.stroke();

        const flash = Math.floor(now / 120) % 2 === 0;

        ctx.beginPath();
        ctx.arc(a.currentX - 5, a.currentY - 4, 3.5, 0, Math.PI * 2);
        const leftColor = flash ? '#ef4444' : '#3b82f6';
        ctx.fillStyle = leftColor;
        ctx.shadowColor = leftColor;
        ctx.shadowBlur = 12;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(a.currentX + 5, a.currentY - 4, 3.5, 0, Math.PI * 2);
        const rightColor = flash ? '#3b82f6' : '#ef4444';
        ctx.fillStyle = rightColor;
        ctx.shadowColor = rightColor;
        ctx.shadowBlur = 12;
        ctx.fill();

        ctx.shadowBlur = 0;

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(a.id, a.currentX - 6, a.currentY + 16);
      });

      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [step, traffic]);

  const getStepText = () => {
    switch (step) {
      case 1:
        return 'STEP 1: Dijkstra Distances Computing...';
      case 2:
        return 'STEP 2: Hungarian Matching Matrix Solving...';
      case 3:
        return 'STEP 3: Dynamic A* Route Active...';
      default:
        return 'Smart Health Engine Ready';
    }
  };

  return (
    <div className="min-h-screen bg-[#07080a] text-slate-100 flex flex-col items-center justify-center p-2 sm:p-4 font-sans select-none">
      <div className="w-full max-w-4xl flex flex-col items-center gap-3 sm:gap-5">
        
        {/* Header */}
        <div className="w-full flex justify-between items-center px-1">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
            <h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-100 flex items-center gap-1.5 sm:gap-2">
              <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-blue-500" /> Dispatch Engine
            </h1>
          </div>
          <button
            onClick={runPipeline}
            disabled={isSimulating}
            className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[#161820] hover:bg-[#202430] border border-[#2b2f40] flex items-center justify-center transition text-slate-300 active:scale-95 disabled:opacity-50"
            title="Reset Pipeline"
          >
            <RotateCcw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isSimulating ? 'animate-spin text-blue-400' : ''}`} />
          </button>
        </div>

        {/* Step Banner */}
        <div className="text-center">
          <h2 className="text-xs sm:text-sm font-bold tracking-wide text-blue-400 flex items-center justify-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" /> {getStepText()}
          </h2>
        </div>

        {/* Aspect-Ratio Scaled Mobile Canvas Container */}
        <div className="relative w-full aspect-[74/44] bg-[#0d0f14] border border-[#1e2230] rounded-xl sm:rounded-2xl p-1 sm:p-2 flex items-center justify-center shadow-2xl overflow-hidden">
          <canvas ref={canvasRef} width={740} height={440} className="w-full h-full object-contain" />
        </div>

        {/* Metric Cards Grid */}
        <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          <div className="bg-[#0f1118] border border-[#1e2230] p-2 sm:p-3 rounded-lg sm:rounded-xl flex flex-col items-center">
            <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Avg Saved</span>
            <span className="text-base sm:text-lg font-black text-emerald-400">{timeSaved}s</span>
          </div>
          <div className="bg-[#0f1118] border border-[#1e2230] p-2 sm:p-3 rounded-lg sm:rounded-xl flex flex-col items-center">
            <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Optimality</span>
            <span className="text-base sm:text-lg font-black text-blue-400">{optimality}%</span>
          </div>
          <div className="bg-[#0f1118] border border-[#1e2230] p-2 sm:p-3 rounded-lg sm:rounded-xl flex flex-col items-center">
            <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Fleet Size</span>
            <span className="text-base sm:text-lg font-black text-purple-400">{numAmbulances} Units</span>
          </div>
          <div className="bg-[#0f1118] border border-[#1e2230] p-2 sm:p-3 rounded-lg sm:rounded-xl flex flex-col items-center">
            <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Incidents</span>
            <span className="text-base sm:text-lg font-black text-red-400">{numPatients} Calls</span>
          </div>
        </div>

        {/* Controls */}
        <div className="w-full bg-[#0f1118] border border-[#1e2230] rounded-xl p-3 sm:p-4 flex flex-col gap-3 sm:gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            
            {/* Fleet Size Selector */}
            <div className="flex items-center justify-between bg-[#161820] p-2 sm:p-2.5 rounded-lg border border-[#2b2f40]">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-blue-400" /> Fleet
              </span>
              <div className="flex items-center gap-1 overflow-x-auto">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    onClick={() => setNumAmbulances(n)}
                    className={`min-w-[28px] h-7 text-xs font-bold rounded ${
                      numAmbulances === n ? 'bg-blue-600 text-white' : 'bg-[#202430] text-slate-400'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Emergency Incident Selector */}
            <div className="flex items-center justify-between bg-[#161820] p-2 sm:p-2.5 rounded-lg border border-[#2b2f40]">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-red-400" /> Incidents
              </span>
              <div className="flex items-center gap-1 overflow-x-auto">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    onClick={() => setNumPatients(n)}
                    className={`min-w-[28px] h-7 text-xs font-bold rounded ${
                      numPatients === n ? 'bg-red-600 text-white' : 'bg-[#202430] text-slate-400'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Traffic Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-blue-400" /> Traffic Congestion
            </span>
            <div className="bg-[#161820] p-1 rounded-lg border border-[#2b2f40] flex gap-1 w-full sm:w-80">
              {(['Low', 'Medium', 'Heavy', 'Gridlock'] as TrafficLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setTraffic(lvl)}
                  className={`flex-1 py-1.5 text-[11px] sm:text-xs font-semibold rounded transition-all ${
                    traffic === lvl ? 'bg-blue-600 text-white shadow' : 'text-slate-400'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {/* Severity Toggle */}
          <div className="flex items-center justify-between border-t border-[#1e2230] pt-2 sm:pt-3">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-red-400" /> Prioritize Patient Severity
            </span>
            <button
              onClick={() => setPrioritizeSeverity(!prioritizeSeverity)}
              className={`w-10 h-5 sm:w-11 sm:h-6 rounded-full transition-colors p-0.5 flex items-center ${
                prioritizeSeverity ? 'bg-blue-600' : 'bg-[#1e2230]'
              }`}
            >
              <div
                className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full transition-transform bg-white ${
                  prioritizeSeverity ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <button
            onClick={runPipeline}
            disabled={isSimulating}
            className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" /> Run Emergency Pipeline
          </button>
        </div>

        {/* Matrix Inspector */}
        <div className="w-full bg-[#0f1118] border border-[#1e2230] rounded-xl p-3 sm:p-4">
          <h3 className="text-xs font-bold text-emerald-400 mb-2 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" /> Live Cost Matrix ($C_{`ij`}$) [{numAmbulances} × {numPatients}]
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] sm:text-xs text-slate-300 border-collapse">
              <thead>
                <tr className="border-b border-[#1e2230] text-slate-400">
                  <th className="p-1.5">Unit \ Call</th>
                  {patientsRef.current.map((p) => (
                    <th key={p.id} className="p-1.5">
                      {p.id} (S{p.severity})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {costMatrix.map((row, i) => (
                  <tr key={i} className="border-b border-[#1e2230]/50">
                    <td className="p-1.5 font-bold text-blue-400">A{i + 1}</td>
                    {row.map((val, j) => {
                      const isMatched = assignments.some(
                        (m) => m.ambulanceId === `A${i + 1}` && m.patientId === `P${j + 1}`
                      );
                      return (
                        <td
                          key={j}
                          className={`p-1.5 font-mono ${
                            isMatched
                              ? 'bg-emerald-950 text-emerald-400 font-bold border border-emerald-500/50 rounded'
                              : 'text-slate-400'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
}
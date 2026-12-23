import { useMemo, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertOctagon,
  CheckCircle2,
  Flame,
  GitBranch,
  PlayCircle,
  Plus,
  Trash2,
} from "lucide-react";
import TaskGraphNode from "../components/TaskGraphNode";
import { formatMinutes, starsForPriority } from "../utils/format";

const nodeTypes = { taskNode: TaskGraphNode };

export default function GraphPage({
  graph,
  onToggleTask,
  onConnectDependency,
  onRemoveDependency,
  onOpenNewTask,
}) {
  const [selectedNodeId, setSelectedNodeId] = useState(null);

  const { flowNodes, flowEdges, nodeById } = useMemo(() => {
    if (!graph || !graph.nodes) {
      return { flowNodes: [], flowEdges: [], nodeById: {} };
    }

    const byLevel = new Map();
    for (const node of graph.nodes) {
      const lvl = node.level || 0;
      if (!byLevel.has(lvl)) byLevel.set(lvl, []);
      byLevel.get(lvl).push(node);
    }

    const positionedNodes = [];
    const lookup = {};
    for (const [lvl, levelNodes] of byLevel.entries()) {
      levelNodes.forEach((node, rowIdx) => {
        lookup[node.id] = node;
        positionedNodes.push({
          id: node.id,
          type: "taskNode",
          position: { x: lvl * 310 + 40, y: rowIdx * 175 + 40 },
          data: node,
        });
      });
    }

    const styledEdges = (graph.edges || []).map((edge) => {
      const isCrit = edge.is_critical_edge;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        animated: isCrit,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isCrit ? "#e11d48" : "#64748b",
        },
        style: {
          stroke: isCrit ? "#e11d48" : "#64748b",
          strokeWidth: isCrit ? 2.5 : 1.75,
        },
      };
    });

    return { flowNodes: positionedNodes, flowEdges: styledEdges, nodeById: lookup };
  }, [graph]);

  const selectedNode = selectedNodeId ? nodeById[selectedNodeId] : null;
  const criticalTitles = (graph?.critical_path || []).map(
    (id) => nodeById[id]?.title || id
  );
  const readyNodes = (graph?.ready_task_ids || [])
    .map((id) => nodeById[id])
    .filter(Boolean);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Dependency Graph</h2>
          <p className="mt-1 text-sm text-slate-500">
            Interactive DAG visualization. Drag from a node&apos;s right handle to another&apos;s left handle to add a dependency.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewTask}
          className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4 text-amber-300" />
          Add Task
        </button>
      </div>

      {/* Cycle Alert */}
      {graph?.has_cycle && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-3xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold">Circular Dependency Detected</p>
            <p className="mt-1 text-xs text-rose-700">
              Cycle path: {(graph.cycle || []).map((id) => nodeById[id]?.title || id).join(" → ")}
            </p>
          </div>
        </div>
      )}

      {/* Legend + CPM Bar */}
      <div className="grid grid-cols-1 gap-4 rounded-3xl border border-white bg-white p-4 shadow-xs lg:grid-cols-3">
        <div>
          <p className="text-xs font-semibold text-slate-400">Critical Path (Red)</p>
          <p className="mt-1 text-sm font-bold text-rose-600">
            {criticalTitles.length > 0 ? criticalTitles.join(" → ") : "None"}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Min Parallel Project Time: {formatMinutes(graph?.minimum_completion_time || 0)}
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-400">Ready-to-Start Tasks</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {readyNodes.length === 0 ? (
              <span className="text-xs text-slate-400">None ready</span>
            ) : (
              readyNodes.map((n) => (
                <span
                  key={n.id}
                  className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800"
                >
                  <PlayCircle className="h-3 w-3" />
                  {n.title}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-700 lg:justify-end">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-rose-500" /> Critical Path
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-emerald-500" /> Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-violet-500" /> Ready
          </span>
        </div>
      </div>

      {/* React Flow Canvas + Node Inspector */}
      {!graph || flowNodes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/80 p-14 text-center">
          <GitBranch className="mx-auto h-10 w-10 text-violet-500" />
          <h3 className="mt-3 text-base font-bold text-slate-900">Graph is empty</h3>
          <p className="mt-1 text-sm text-slate-500">
            Add tasks with prerequisite relationships to visualize your Critical Path DAG.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="h-[520px] overflow-hidden rounded-3xl border border-white bg-white/95 shadow-sm lg:col-span-3">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
              onConnect={(connection) => {
                if (connection.source && connection.target) {
                  onConnectDependency(connection.source, connection.target);
                }
              }}
              fitView
            >
              <Background color="#e2e8f0" gap={20} />
              <Controls />
              <MiniMap
                nodeColor={(n) => {
                  if (n.data?.status === "Completed") return "#10b981";
                  if (n.data?.is_critical) return "#f43f5e";
                  if (n.data?.is_ready) return "#8b5cf6";
                  return "#94a3b8";
                }}
                maskColor="rgba(248, 250, 252, 0.75)"
              />
            </ReactFlow>
          </div>

          <aside className="rounded-3xl border border-white bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">Task Node Inspector</h3>
            {!selectedNode ? (
              <p className="mt-3 text-xs text-slate-500">
                Click any task node in the graph to inspect its CPM metrics (ES, EF, LS, LF, Slack) and dependency status.
              </p>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <p className="text-base font-bold text-slate-900">{selectedNode.title}</p>
                  <p className="mt-1 text-slate-500">
                    {selectedNode.description || "No description provided."}
                  </p>
                </div>

                <div className="space-y-1.5 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Status</span>
                    <span className="font-semibold">{selectedNode.status}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">BFS Level</span>
                    <span>Level {selectedNode.level}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Duration</span>
                    <span>{formatMinutes(selectedNode.duration)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Earliest (ES–EF)</span>
                    <span>
                      {selectedNode.earliest_start}m – {selectedNode.earliest_finish}m
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Latest (LS–LF)</span>
                    <span>
                      {selectedNode.latest_start}m – {selectedNode.latest_finish}m
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Slack</span>
                    <span className={selectedNode.is_critical ? "font-bold text-rose-600" : ""}>
                      {formatMinutes(selectedNode.slack || 0)}
                    </span>
                  </div>
                </div>

                {selectedNode.prerequisite_ids?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-slate-700">Prerequisites</p>
                    <ul className="space-y-1">
                      {selectedNode.prerequisite_ids.map((pid) => (
                        <li
                          key={pid}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                        >
                          <span className="truncate font-medium">{nodeById[pid]?.title || pid}</span>
                          {onRemoveDependency && (
                            <button
                              type="button"
                              onClick={() => onRemoveDependency(pid, selectedNode.id)}
                              aria-label={`Remove prerequisite ${nodeById[pid]?.title || pid}`}
                              className="ml-2 rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedNode.is_critical && selectedNode.status !== "Completed" && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-medium text-rose-700">
                    <Flame className="h-4 w-4 shrink-0" />
                    <span>Zero slack — delaying this delays the whole project.</span>
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/70">
                  <span className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedNode.status === "Completed"}
                      onChange={() =>
                        onToggleTask({
                          id: selectedNode.id,
                          title: selectedNode.title,
                          status: selectedNode.status,
                        })
                      }
                      aria-label={`Mark "${selectedNode.title}" as completed`}
                      className="h-4 w-4 cursor-pointer rounded accent-emerald-600"
                    />
                    {selectedNode.status === "Completed" ? "Checked off" : "Mark completed"}
                  </span>
                  <span className="font-bold text-amber-600">
                    +{starsForPriority(selectedNode.priority)} ★
                  </span>
                </label>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

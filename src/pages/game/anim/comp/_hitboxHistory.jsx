import { useEffect, useMemo, useState } from "react";
import { host } from "../../../../stuff";
import { EmptyState, LoadingState, ErrorState, cx } from "../../../../components/ui";

const FIELD_LABELS = {
  AoERadiusX: "Width",
  AoERadiusY: "Height",
  CenterOffsetX: "Center X",
  CenterOffsetY: "Center Y",
  CastTime: "Timing",
};
const SHAPE_FIELDS = ["AoERadiusX", "AoERadiusY", "CenterOffsetX", "CenterOffsetY"];

const clean = (value) => String(value ?? "").trim();

function castSeriesToken(value, index) {
  const text = clean(value);
  const parts = text ? text.split(",").map((entry) => entry.trim()) : [];
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0];
  return index < parts.length && parts[index] ? parts[index] : "0";
}

function runtimeNumber(value) {
  const token = clean(value);
  if (!token || token === "!") return Number.NaN;
  const parsed = Number.parseFloat(token);
  if (!Number.isFinite(parsed)) return Number.NaN;
  return parsed === 2147483647 ? Number.NaN : parsed;
}

function trajectoryValue(value, activeTick, activeCount) {
  const values = clean(value).split("~").map(runtimeNumber);
  if (!values.length || values.some((entry) => !Number.isFinite(entry))) return Number.NaN;
  if (values.length === 1) return values[0];
  const count = Math.max(1, Math.trunc(activeCount));
  const tick = Math.max(0, Math.min(count - 1, Math.trunc(activeTick)));
  const sections = values.length - 1;
  const sectionSpan = (count - 1) / sections;
  const section = Math.min(sections - 1, Math.max(0, Math.trunc((tick / count) * sections)));
  const segmentStart = Math.trunc(section * sectionSpan);
  const segmentEnd = Math.max(segmentStart + 1, Math.trunc((section + 1) * sectionSpan));
  const blend = Math.max(0, (tick - segmentStart) / (segmentEnd - segmentStart));
  return values[section] + (values[section + 1] - values[section]) * blend;
}

function timedScalar(value, activeTick, activeCount) {
  const token = clean(value);
  if (!token || token === "!") return Number.NaN;
  const count = Math.max(1, Math.trunc(activeCount));
  const tick = Math.max(0, Math.min(count - 1, Math.trunc(activeTick)));
  if (token.startsWith("t")) {
    const parsed = Number.parseFloat(token.slice(1));
    return Number.isFinite(parsed) ? parsed / count : Number.NaN;
  }
  if (token.includes("|")) {
    const alternatives = token.split("|").map((entry) => Number.parseFloat(entry)).filter(Number.isFinite);
    return alternatives.length ? alternatives[tick % alternatives.length] : Number.NaN;
  }
  return trajectoryValue(token, tick, count);
}

export function numericGroupAt(value, activeTick, activeCount) {
  const token = clean(value);
  if (!token.includes("&")) {
    const single = timedScalar(token, activeTick, activeCount);
    return Number.isFinite(single) ? [single] : [];
  }
  return token.split("&").map((entry) => trajectoryValue(entry, activeTick, activeCount)).filter(Number.isFinite);
}

export function useHitboxHistory(powerNames) {
  const key = powerNames.join(",");
  const [state, setState] = useState({ key: "", data: null, loading: false, building: false, error: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    let retry;
    setState((current) => ({ key, data: current.key === key ? current.data : null, loading: true, building: current.key === key && current.building, error: "" }));
    fetch(`${host}/game/animations/hitbox-history?powers=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Request failed with ${response.status}`);
        const data = await response.json();
        if (response.status === 202) {
          setState({ key, data: null, loading: true, building: true, error: "" });
          retry = setTimeout(() => setAttempt((value) => value + 1), 5000);
          return;
        }
        setState({ key, data, loading: false, building: false, error: "" });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setState({ key, data: null, loading: false, building: false, error: error?.message || "Couldn't load the hitbox history." });
      });
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [key, attempt]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}

export function historyPatches(data, shapeOnly) {
  const byManifest = new Map();
  for (const [powerName, power] of Object.entries(data?.powers || {})) {
    for (const change of power.changes || []) {
      if (shapeOnly && change.type === "changed" && !change.fields.some((field) => SHAPE_FIELDS.includes(field))) continue;
      const patch = byManifest.get(change.manifest) || {
        manifest: change.manifest,
        patch: change.patch,
        date: change.date,
        order: change.order,
        previousPatch: change.previousPatch,
        powers: [],
      };
      patch.powers.push({ powerName, change });
      byManifest.set(change.manifest, patch);
    }
  }
  return [...byManifest.values()].sort((left, right) => left.order - right.order);
}

function valuesAt(changes, order, side) {
  const later = (changes || []).filter((change) => (side === "before" ? change.order <= order : change.order < order));
  if (!later.length) return { same: true };
  const first = later[later.length - 1];
  if (!first.before) return { missing: true };
  return { values: first.before };
}

export function historyStates(data, patch, side) {
  if (!data || !patch) return null;
  return Object.fromEntries(Object.entries(data.powers || {}).map(([powerName, power]) => [powerName, valuesAt(power.changes, patch.order, side)]));
}

function castCanHit(power, eventIndex, activeTick, activeCount) {
  if (clean(power?.data?.AllowHitOnZeroDamage).toLowerCase() === "true") return true;
  const damage = castSeriesToken(power?.data?.BaseDamage, eventIndex);
  return numericGroupAt(damage, activeTick, activeCount).some((value) => Math.trunc(value) !== 0);
}

export function ghostHitboxes(combat, states) {
  if (!combat || !states) return [];
  const current = combat.hitboxes || [];
  const entityHeight = Number(combat.timing?.entityHeight) || 160;
  const fallbackOrigin = current[0]
    ? { x: current[0].originX, y: current[0].originY }
    : { x: 512 + (combat.actorOffset?.x || 0), y: 512 + (combat.actorOffset?.y || 0) - entityHeight / 2 };
  const ghosts = [];
  for (const event of combat.activeEvents || []) {
    const state = states[event.powerName];
    const eventIndex = event.index;
    const own = current.filter((box) => box.powerName === event.powerName && box.eventIndex === eventIndex);
    if (!state || state.same || state.missing) continue;
    const power = (combat.timeline || []).find((entry) => entry.powerName === event.powerName);
    if (!castCanHit(power, eventIndex, event.internalTick || 0, event.activeCount || 1)) continue;
    const origin = own[0] ? { x: own[0].originX, y: own[0].originY } : fallbackOrigin;
    const at = (field) => numericGroupAt(castSeriesToken(state.values[field], eventIndex), event.internalTick || 0, event.activeCount || 1);
    const radiiX = at("AoERadiusX");
    const radiiY = at("AoERadiusY");
    const offsetsX = at("CenterOffsetX");
    const offsetsY = at("CenterOffsetY");
    radiiX.forEach((radiusX, index) => {
      const radiusY = radiiY[index] ?? radiiY[0] ?? radiusX;
      if (radiusX <= 0 || radiusY <= 0) return;
      const x = offsetsX[index] ?? offsetsX[0] ?? 0;
      const y = offsetsY[index] ?? offsetsY[0] ?? 0;
      const match = own.find((box) => box.index === index);
      if (match && match.radiusX === radiusX && match.radiusY === radiusY && match.x === x && match.y === y) return;
      ghosts.push({
        index,
        eventIndex,
        powerName: event.powerName,
        radiusX,
        radiusY,
        x,
        y,
        originX: origin.x,
        originY: origin.y,
      });
    });
  }
  return ghosts;
}

function formatDate(value) {
  const date = new Date(Number(value) * 1000);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function patchLabel(patch) {
  return patch?.patch && patch.patch !== "null" ? `Patch ${patch.patch}` : "Unnumbered update";
}

function seriesDiff(before, after) {
  const left = clean(before) ? clean(before).split(",") : [];
  const right = clean(after) ? clean(after).split(",") : [];
  if (left.length <= 1 && right.length <= 1) return [{ hit: null, before: left[0] || "", after: right[0] || "" }];
  const count = Math.max(left.length, right.length);
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const b = left.length === 1 ? left[0] : left[index] ?? "";
    const a = right.length === 1 ? right[0] : right[index] ?? "";
    if (b !== a) rows.push({ hit: index + 1, before: b, after: a });
  }
  return rows;
}

function FieldChange({ field, before, after }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 text-[10px]">
      <span className="text-slate-500">{FIELD_LABELS[field] || field}</span>
      <span className="min-w-0 space-y-0.5">
        {seriesDiff(before, after).map((row) => (
          <span key={row.hit ?? "all"} className="block break-all font-mono">
            {row.hit && <span className="mr-1 text-slate-500">Hit {row.hit}</span>}
            <span className="text-rose-300">{row.before.replaceAll("&", " & ") || "none"}</span>
            <span className="text-slate-600"> → </span>
            <span className="text-emerald-200">{row.after.replaceAll("&", " & ") || "none"}</span>
          </span>
        ))}
      </span>
    </div>
  );
}

function PatchCard({ patch, active, onSelect, showFields }) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={active} className={cx("w-full rounded-xl border p-2 text-left", active ? "border-violet-400 bg-violet-500/15" : "border-slate-700 bg-slate-950/60 hover:border-violet-400/70 hover:bg-violet-500/10")}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold text-white">{patchLabel(patch)}</span>
        <span className="shrink-0 text-[10px] text-slate-500">{formatDate(patch.date)}</span>
      </div>
      <div className="mt-1 space-y-1.5">
        {patch.powers.map(({ powerName, change }) => (
          <div key={powerName}>
            <div className="flex flex-wrap items-center gap-1">
              <span className="break-all font-mono text-[10px] font-bold text-slate-300">{powerName}</span>
              {change.type === "added" && <span className="rounded bg-emerald-500/20 px-1.5 text-[10px] font-bold text-emerald-100">Added</span>}
              {change.type === "removed" && <span className="rounded bg-rose-500/20 px-1.5 text-[10px] font-bold text-rose-100">Removed</span>}
              {change.type === "changed" && change.fields.map((field) => (
                <span key={field} className={cx("rounded px-1.5 text-[10px] font-bold", field === "CastTime" ? "bg-sky-500/15 text-sky-200" : "bg-amber-500/15 text-amber-100")}>{FIELD_LABELS[field] || field}</span>
              ))}
            </div>
            {showFields && change.type === "changed" && (
              <div className="mt-1 space-y-0.5">
                {change.fields.map((field) => <FieldChange key={field} field={field} before={change.before?.[field]} after={change.after?.[field]} />)}
              </div>
            )}
          </div>
        ))}
      </div>
    </button>
  );
}

export function HistoryPanel({ frame, history, historyManifest, setHistoryManifest, historySide, setHistorySide, showHitboxes, setShowHitboxes }) {
  const [shapeOnly, setShapeOnly] = useState(true);
  const patches = useMemo(() => {
    const filtered = historyPatches(history.data, shapeOnly);
    if (!historyManifest || filtered.some((patch) => patch.manifest === historyManifest)) return filtered;
    const kept = new Set(filtered.map((patch) => patch.manifest));
    return historyPatches(history.data, false).filter((patch) => patch.manifest === historyManifest || kept.has(patch.manifest));
  }, [history.data, shapeOnly, historyManifest]);
  const selected = patches.find((patch) => patch.manifest === historyManifest) || null;
  const powers = frame?.combat?.timeline || [];
  if (!powers.length) return <EmptyState bare title="No move uses this animation" />;
  if (history.error) return <div className="p-3"><ErrorState message="Couldn't load the hitbox history." detail={history.error} onRetry={history.retry} /></div>;
  if (!history.data) return <div className="p-3"><LoadingState inline label={history.building ? "Building the hitbox history for every patch. This takes a few seconds the first time." : "Loading hitbox history"} /></div>;
  const pick = (manifest) => {
    setHistoryManifest(manifest === historyManifest ? "" : manifest);
    if (manifest !== historyManifest && !showHitboxes) setShowHitboxes(true);
  };
  return (
    <div className="space-y-3 p-3">
      <div className="text-xs text-slate-400">
        {patches.length
          ? `${patches.length} ${patches.length === 1 ? "patch changed" : "patches changed"} ${powers.length === 1 ? "this move's" : "these moves'"} hitboxes. Pick one to draw the old hitboxes over the current ones.`
          : "No recorded patch changed these hitboxes."}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex overflow-hidden rounded-md border border-slate-700 text-[11px]">
          {[["before", "Before the patch"], ["after", "After the patch"]].map(([value, label]) => (
            <button key={value} type="button" onClick={() => setHistorySide(value)} className={cx("px-2 py-1 font-bold", historySide === value ? "bg-violet-500/30 text-violet-100" : "text-slate-400 hover:text-slate-200")}>{label}</button>
          ))}
        </span>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
          <input type="checkbox" checked={!shapeOnly} onChange={(event) => setShapeOnly(!event.target.checked)} className="accent-violet-400" />
          Include timing-only changes
        </label>
      </div>
      {selected && (
        <div className="rounded-xl border border-violet-400/40 bg-violet-500/10 p-2 text-[11px] text-violet-100">
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-5 rounded-sm border-2 border-dashed border-violet-300" />
            <span>{historySide === "before" ? `Hitboxes before ${patchLabel(selected).toLowerCase()}` : `Hitboxes right after ${patchLabel(selected).toLowerCase()}`}</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="inline-block h-3 w-5 rounded-sm border-2 border-rose-400" />
            <span>Hitboxes now</span>
          </div>
          {Object.values(historyStates(history.data, selected, historySide) || {}).every((state) => state.same) && <div className="mt-1 text-violet-200/70">No later patch changed these hitboxes, so they match the current ones.</div>}
          {selected.powers.some(({ change }) => change.fields?.includes("CastTime")) && <div className="mt-1 text-violet-200/70">This patch also moved the hit timing. Old hitboxes are drawn on the current timing.</div>}
          <button type="button" onClick={() => setHistoryManifest("")} className="mt-1.5 font-bold text-violet-200 hover:underline">Stop comparing</button>
        </div>
      )}
      <div className="space-y-1.5">
        {patches.map((patch) => (
          <PatchCard key={patch.manifest} patch={patch} active={patch.manifest === historyManifest} onSelect={() => pick(patch.manifest)} showFields={patch.manifest === historyManifest} />
        ))}
      </div>
    </div>
  );
}

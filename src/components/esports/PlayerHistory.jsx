import { useEffect, useId, useRef, useState } from "react";
import { EventDetail } from "./PlayerEvent";
import { apiUrl, Avatar, Empty, ErrorNote, FlagIcon, Loading, modeName, ordinal, SearchInput, Tabs, useApi, useDebounced, useQueryState } from "./ui";

const eventLabel = (event) => modeName(event.gameMode ?? event.game_mode) || event.name || event.event_name;
const finish = (event) => (event.disqualified ? "DQ" : event.placement ? ordinal(event.placement) : null);

export function PlayerHistory({ tournamentId, eventId }) {
  const [playerId, setPlayerId] = useQueryState("history", "");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef(null);
  const listId = useId();
  const term = search.trim();
  const query = useDebounced(term);
  const results = useApi(query ? apiUrl(`/tournaments/${tournamentId}/players`, { search: query, limit: 8 }) : null);
  const settled = query === term && !results.loading;
  const players = term && results.data ? results.data.players : [];
  const showList = open && Boolean(term);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const pick = (player) => { setPlayerId(player.playerId); setSearch(""); setOpen(false); };
  const onKeyDown = (event) => {
    if (event.key === "Escape") setOpen(false);
    if (!showList || !players.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((active + (event.key === "ArrowDown" ? 1 : -1) + players.length) % players.length);
    } else if (event.key === "Enter" && settled) {
      event.preventDefault();
      pick(players[active] ?? players[0]);
    }
  };

  return (
    <div className="grid gap-3">
      <div ref={root} className="relative w-full max-w-md" onFocus={() => setOpen(true)} onKeyDown={onKeyDown}>
        <SearchInput value={search} onChange={(value) => { setSearch(value); setOpen(true); }} placeholder="See a player's matches here" />
        {showList && (
          <div id={listId} role="listbox" aria-label="Players in this tournament" className="absolute inset-x-0 top-full z-30 mt-1 max-h-96 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-2xl">
            {results.error && <div className="p-2"><ErrorNote message={results.error} onRetry={results.retry} /></div>}
            {!results.error && !players.length && <div className="px-2 py-2 text-sm text-slate-400">{settled ? `No player here matches “${term}”.` : "Searching…"}</div>}
            {players.map((player, index) => (
              <button
                key={player.playerId}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(player)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left ${index === active ? "bg-slate-800" : ""}`}
              >
                <Avatar src={player.image} name={player.name} size="sm" playerId={player.playerId} />
                <span className="flex min-w-0 flex-1 items-center gap-1.5 font-bold text-white"><FlagIcon country={player.country} className="h-4 w-4 shrink-0" /><span className="truncate">{player.name}</span></span>
                <span className="shrink-0 text-xs font-semibold text-slate-400">
                  {player.events.slice(0, 2).map((event) => [eventLabel(event), finish(event)].filter(Boolean).join(" ")).join(" · ")}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {playerId && <PlayerRun key={`${tournamentId}:${playerId}`} tournamentId={tournamentId} playerId={playerId} eventId={eventId} onClose={() => setPlayerId("")} />}
    </div>
  );
}

function PlayerRun({ tournamentId, playerId, eventId, onClose }) {
  const detail = useApi(apiUrl(`/tournaments/${tournamentId}/players/${encodeURIComponent(playerId)}`));
  const [chosen, setChosen] = useState("");
  const events = detail.data?.events ?? [];
  const player = detail.data?.player;
  const selected = events.find((event) => event.event_id === chosen) ?? events.find((event) => event.event_id === String(eventId)) ?? events[0];
  return (
    <section aria-label="Player history" className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {player && (
          <a href={`/esports/player/id/${player.playerId}`} className="flex min-w-0 items-center gap-2 text-xl font-black text-white hover:text-blue-300">
            <Avatar src={player.image} name={player.name} size="md" playerId={player.playerId} />
            <span className="truncate">{player.name}</span>
          </a>
        )}
        {events.length > 1 && (
          <Tabs value={selected.event_id} onChange={setChosen} label="Events" tabs={events.map((event) => ({ key: event.event_id, label: event.event_name }))} />
        )}
        <button type="button" onClick={onClose} className="ml-auto rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-bold text-slate-100 hover:bg-slate-700">Close</button>
      </div>
      {detail.error && <ErrorNote message={detail.error} onRetry={detail.retry} />}
      {!detail.data && detail.loading && <Loading label="Loading player…" />}
      {detail.data && !selected && <Empty>This player has no events here.</Empty>}
      {selected && <EventDetail key={selected.event_id} playerId={player.playerId} event={selected} />}
    </section>
  );
}

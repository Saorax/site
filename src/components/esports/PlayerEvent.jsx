import { useState } from "react";
import { host } from "../../stuff";
import { mapName, useLegendNames } from "./MatchPages";
import { apiUrl, Avatar, Badge, date, Empty, ErrorNote, Loading, modeName, money, number, ordinal, useApi } from "./ui";

export const legendArt = (name) => `${host}/game/legends/art/${encodeURIComponent(name ?? "")}`;
export const mapArt = (name) => `${host}/game/maps/thumbnail/${encodeURIComponent(name ?? "")}`;
export const hide = (event) => { event.currentTarget.style.visibility = "hidden"; };

export function WinBar({ wins, total, label }) {
  const rate = total > 0 ? (wins / total) * 100 : 0;
  return (
    <div>
      <div className="flex justify-between text-sm font-bold">
        <span className="text-sky-500">{number(wins)}W</span>
        <span className="text-slate-300">{number(total)} {label} · {rate.toFixed(1)}%</span>
        <span className="text-rose-500">{number(total - wins)}L</span>
      </div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-rose-500/70"><div className="h-full bg-sky-500" style={{ width: `${rate}%` }} /></div>
    </div>
  );
}

export function EventImage({ src, name, size = "h-12 w-12" }) {
  return src
    ? <img src={src} alt="" loading="lazy" className={`${size} shrink-0 rounded-xl object-cover`} />
    : <div className={`${size} grid shrink-0 place-items-center rounded-xl text-lg font-black bg-slate-700 text-slate-200`}>{String(name ?? "?")[0]?.toUpperCase()}</div>;
}

export function EventDetail({ playerId, event }) {
  const detail = useApi(apiUrl(`/players/${playerId}/events/${event.event_id}`));
  const legendName = useLegendNames();
  const [openSet, setOpenSet] = useState(null);
  const data = detail.data;
  const summary = data?.summary;

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/80">
      <div className="flex flex-wrap items-center gap-3 p-3 bg-slate-800">
        <EventImage src={event.tournament_image} name={event.tournament_name} size="h-20 w-20" />
        <div className="min-w-0 flex-1">
          <a href={`/esports/event/${event.event_id}`} className="text-2xl font-black hover:text-blue-500 text-white">{event.tournament_name}</a>
          <div className="text-sm font-semibold text-slate-500">{event.event_name} · {date(event.starts_at)} · {modeName(event.game_mode)}{event.region ? ` · ${event.region}` : ""}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-slate-200">
            <span><b>{event.disqualified ? "DQ" : ordinal(event.placement)}</b> out of {number(event.entrant_count)}</span>
            {event.seed && <span className="font-bold">Seed {ordinal(event.seed)}</span>}
            {Number(event.recorded_prize_usd) > 0 && <span className="font-black text-emerald-400">{money(event.recorded_prize_usd)}</span>}
            {event.is_official && <Badge tone="blue">Official</Badge>}
          </div>
        </div>
        {summary && (
          <div className="grid w-full gap-3 sm:w-auto sm:min-w-[22rem] sm:grid-cols-2">
            <WinBar wins={summary.setWins} total={summary.setWins + summary.setLosses} label="sets" />
            <WinBar wins={summary.gameWins} total={summary.gameWins + summary.gameLosses} label="games" />
          </div>
        )}
      </div>
      {detail.error && <div className="p-3"><ErrorNote message={detail.error} onRetry={detail.retry} /></div>}
      {!data && detail.loading && <Loading bare label="Loading event…" />}
      {data && (
        <div className="grid gap-3 p-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <UsageGrid title="Legends Played" rows={summary.legends} kind="legend" legendName={legendName} empty="No legends reported" />
            <UsageGrid title="Stages Played" rows={summary.maps} kind="map" empty="No stages reported" />
          </div>
          <div>
            <h3 className="mb-2 text-lg font-black text-white">Sets</h3>
            {!data.sets.length && <Empty bare>No sets recorded for this event.</Empty>}
            <div className="grid items-start gap-2 min-[137.5rem]:grid-cols-2">
              {data.sets.map((set) => (
                <SetRow key={set.id} set={set} open={openSet === set.id} onToggle={() => setOpenSet(openSet === set.id ? null : set.id)} legendName={legendName} />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function UsageGrid({ title, rows, kind, legendName, empty, onPick, picked, perspective = "mine" }) {
  return (
    <div className="rounded-xl p-3 bg-slate-950/60">
      <h3 className="mb-2 text-base font-black text-white">{title}</h3>
      {!rows?.length && <div className="text-sm font-semibold text-slate-500">{empty}</div>}
      <div className="grid max-h-[26rem] grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2 overflow-y-auto pr-1">
        {(rows ?? []).map((row) => {
          const name = kind === "legend" ? legendName?.(row.name) ?? row.name : mapName(row.name);
          const wins = perspective === "mine" ? row.wins : row.known - row.wins;
          const body = kind === "legend" ? (
            <div className="flex items-center gap-3">
              <img src={legendArt(row.name)} alt="" loading="lazy" onError={hide} className="h-12 w-12 shrink-0 rounded-lg object-cover bg-slate-800" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-black text-white">{name}</div>
                <UsageLine games={row.games} wins={wins} known={row.known} />
              </div>
            </div>
          ) : (
            <div className="relative h-20 overflow-hidden rounded-lg bg-slate-700">
              <img src={mapArt(row.name)} alt="" loading="lazy" onError={hide} className="absolute inset-0 h-full w-full object-cover brightness-50" />
              <div className="relative flex h-full flex-col items-center justify-center px-2 text-center text-white">
                <div className="font-black">{name}</div>
                <div className="text-xs font-bold">{row.games} {row.games === 1 ? "game" : "games"}{row.known ? ` · ${wins} ${wins === 1 ? "win" : "wins"}` : ""}</div>
              </div>
            </div>
          );
          const active = picked && picked === row.name;
          return onPick
            ? <button key={row.name} type="button" onClick={() => onPick(row)} className={`rounded-xl p-2 text-left transition ${active ? "ring-2 ring-blue-400 bg-blue-500/15" : "bg-slate-900 hover:bg-slate-800"}`}>{body}</button>
            : <div key={row.name} className={kind === "legend" ? "rounded-xl p-2 bg-slate-900" : ""}>{body}</div>;
        })}
      </div>
    </div>
  );
}

export function UsageLine({ games, wins, known }) {
  if (!known) return <div className="text-xs font-semibold text-slate-500">{games} {games === 1 ? "game" : "games"}</div>;
  const rate = (100 * wins) / known;
  return (
    <div>
      <div className="flex justify-between text-[11px] font-bold">
        <span className="text-sky-500">{wins}W</span>
        <span className="text-slate-500">{games} games · {rate.toFixed(0)}%</span>
        <span className="text-rose-500">{known - wins}L</span>
      </div>
      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-rose-500/70"><div className="h-full bg-sky-500" style={{ width: `${rate}%` }} /></div>
    </div>
  );
}

function TeamPicks({ players, picks, legendName, right = false }) {
  return (
    <div className={`grid min-w-0 gap-1 ${right ? "justify-items-end" : ""}`}>
      {players.map((player, index) => (
        <div key={`${player.playerId ?? player.name}:${index}`} className={`flex min-w-0 items-center gap-2 ${right ? "flex-row-reverse" : ""}`}>
          {(picks[index] ?? []).map((legend, position) => <img key={`${legend}:${position}`} src={legendArt(legend)} title={legendName(legend)} alt={legendName(legend)} onError={hide} className="h-8 w-8 shrink-0 rounded-lg object-cover bg-slate-800" />)}
          <span className="min-w-0 truncate text-xs font-semibold text-slate-400">{player.name}</span>
        </div>
      ))}
    </div>
  );
}

export function SetRow({ set, open, onToggle, legendName, showEvent }) {
  const opponent = set.opponent ?? {};
  const scored = (set.myScore ?? -1) >= 0 && (set.theirScore ?? -1) >= 0;
  const legendIcon = (legend) => <img key={legend} src={legendArt(legend)} title={legendName(legend)} alt={legendName(legend)} onError={hide} className="h-10 w-10 rounded-lg object-cover bg-slate-800" />;
  return (
    <div className={`overflow-hidden rounded-xl border ${set.won ? "border-emerald-500/30" : "border-rose-500/30"}`}>
      <button type="button" onClick={onToggle} className="grid w-full grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left hover:bg-slate-800/50">
        <span className={`text-center text-xl font-black tabular-nums ${set.won ? "text-emerald-500" : "text-rose-500"}`}>
          {scored ? `${set.myScore} - ${set.theirScore}` : set.myScore === -1 || set.theirScore === -1 ? "DQ" : set.won ? "W" : "L"}
        </span>
        <div className={`flex min-w-0 gap-x-3 gap-y-1 ${opponent.members?.length > 1 ? "flex-col sm:flex-row sm:items-center" : "items-center"}`}>
          {opponent.members?.length > 1 ? (
            <div className="grid min-w-0 gap-1 sm:shrink-0">
              {opponent.members.map((member, index) => (
                <span key={`${member.playerId ?? member.name}:${index}`} className="flex min-w-0 items-center gap-2">
                  <Avatar src={member.image} name={member.name} size="sm" playerId={member.playerId} />
                  <span className="truncate font-black text-white sm:max-w-[10rem]">{member.name}</span>
                </span>
              ))}
            </div>
          ) : (
            <div className="flex shrink-0 -space-x-3">
              {(opponent.members?.length ? opponent.members : [{ name: opponent.name }]).map((member, index) => <Avatar key={index} src={member.image} name={member.name} size="md" playerId={member.playerId} />)}
            </div>
          )}
          <div className="min-w-0">
            {!(opponent.members?.length > 1) && <div className="truncate font-black text-white">{opponent.name}</div>}
            <div className="truncate text-xs font-semibold text-slate-500">
              {showEvent ? `${showEvent} · ` : ""}{set.roundName}
              {opponent.seed ? ` · Seed ${opponent.seed}` : ""}{opponent.placement ? ` · Placed ${ordinal(opponent.placement)}` : ""}
            </div>
          </div>
        </div>
        <span className="text-xs font-bold text-slate-500">{set.games.length ? `${set.games.length} games ${open ? "▴" : "▾"}` : date(set.at)}</span>
      </button>
      {open && (
        <div className="grid gap-1 border-t p-3 border-slate-800 bg-slate-950/50">
          {opponent.members?.some((member) => member.playerId) && (
            <div className="mb-1 flex flex-wrap gap-3 text-xs font-bold">
              {opponent.members.filter((member) => member.playerId).map((member) => <a key={member.playerId} href={`/esports/player/id/${member.playerId}`} className="hover:underline text-blue-300">{member.name}'s profile →</a>)}
            </div>
          )}
          {set.games.map((game) => (
            <div key={game.gameNumber} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {game.mineByPlayer && set.team ? <TeamPicks players={set.team} picks={game.mineByPlayer} legendName={legendName} /> : game.mine.map(legendIcon)}
                {game.won !== null && <span className={`font-mono text-2xl font-black ${game.won ? "text-emerald-500" : "text-rose-500"}`}>{game.won ? "W" : "L"}</span>}
              </div>
              <div className="text-center">
                <div className="text-sm font-black text-white">Game {game.gameNumber}</div>
                {game.map && <div className="text-xs font-semibold text-slate-500">{mapName(game.map)}</div>}
              </div>
              <div className="flex items-center justify-end gap-2">
                {game.won !== null && <span className={`font-mono text-2xl font-black ${!game.won ? "text-emerald-500" : "text-rose-500"}`}>{!game.won ? "W" : "L"}</span>}
                {game.theirsByPlayer && opponent.members?.length > 1 ? <TeamPicks players={opponent.members} picks={game.theirsByPlayer} legendName={legendName} right /> : game.theirs.map(legendIcon)}
              </div>
            </div>
          ))}
          {!set.games.length && <div className="text-sm font-semibold text-slate-500">No game data reported.</div>}
          <a href={`/esports/set/${set.id}`} className="mt-1 text-xs font-black hover:underline text-blue-300">Open match page →</a>
        </div>
      )}
    </div>
  );
}

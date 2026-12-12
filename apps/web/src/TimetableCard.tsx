/**
 * A timetable from a picture (plan, section 22.1, "Timetables in many
 * formats", slice 3): the picture beside a grid of its lines, as the pilot
 * (or Claude) read them; the check marks the lines to look at again, the
 * timetable is saved, shared as CSV, and its routes planned as a tour. The
 * picture stays in the browser: it is never sent or kept.
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  LineReading,
  TimeBasis,
  TimetableLayout,
  parseTimetableCsv,
  timetableCsv,
  type AircraftClassId,
  type TimetableFinding,
  type TimetableLine,
  TimetableSourceId,
  TimetableSources,
} from '@xtour/core';
import { api, type TimetableCheck, type TimetableDraft, type TimetableSummary } from './api-client';
import { AirlineTourPlanner } from './AirlineTourPlanner';
import { BuiltInTimetableBoards } from './TimetableBoard';
import { errorText } from './error-text';
import { useConfirm } from './ConfirmDialog';

const SourceNoteKeys: Readonly<Record<TimetableSourceId, CommonKey>> = {
  [TimetableSourceId.timetableImages]: CommonKey.timetableSourceTimetableImages,
  [TimetableSourceId.avitta]: CommonKey.timetableSourceAvitta,
};

const emptyLine: TimetableLine = {
  from: '',
  fromIdent: null,
  to: '',
  toIdent: null,
  flightNumber: null,
  aircraft: null,
  days: null,
  departs: null,
  arrives: null,
  fare: null,
  remarks: null,
  reading: LineReading.sure,
};

const emptyDraft: TimetableDraft = {
  title: '',
  issuer: null,
  validFrom: null,
  validTo: null,
  timeBasis: TimeBasis.unknown,
  currency: null,
  layout: TimetableLayout.airportBoard,
  pictureName: null,
  lines: [emptyLine],
};

/** Empty text is null, as the timetable keeps it. */
const orNull = (value: string): string | null => (value.trim() === '' ? null : value);

type TextColumn =
  'from' | 'to' | 'flightNumber' | 'aircraft' | 'days' | 'departs' | 'arrives' | 'fare';
type IdentColumn = 'fromIdent' | 'toIdent';

/** Each grid column's name, for the label of its cells. */
const ColumnKeys: Readonly<Record<TextColumn | IdentColumn, CommonKey>> = {
  from: CommonKey.timetableFrom,
  fromIdent: CommonKey.timetableFromIdent,
  to: CommonKey.timetableTo,
  toIdent: CommonKey.timetableToIdent,
  flightNumber: CommonKey.timetableFlight,
  aircraft: CommonKey.timetableAircraft,
  days: CommonKey.timetableDays,
  departs: CommonKey.timetableDeparts,
  arrives: CommonKey.timetableArrives,
  fare: CommonKey.timetableFare,
};

const IssueKeys: Readonly<Record<TimetableFinding['issue'], CommonKey>> = {
  unread: CommonKey.timetableIssueUnread,
  unsure: CommonKey.timetableIssueUnsure,
  'no-airport': CommonKey.timetableIssueNoAirport,
  'same-airport': CommonKey.timetableIssueSameAirport,
  'bad-days': CommonKey.timetableIssueBadDays,
  'bad-time': CommonKey.timetableIssueBadTime,
  'too-fast': CommonKey.timetableIssueTooFast,
  'too-slow': CommonKey.timetableIssueTooSlow,
};

export function TimetableCard({
  aircraftClass,
  onSaved,
}: {
  readonly aircraftClass: AircraftClassId;
  readonly onSaved: (grandTourId: string) => void;
}) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<readonly TimetableSummary[]>([]);
  const [draft, setDraft] = useState<TimetableDraft>(emptyDraft);
  const [origin, setOrigin] = useState({ city: '', ident: '' });
  const [picture, setPicture] = useState<string>();
  const [csv, setCsv] = useState('');
  const [csvSkipped, setCsvSkipped] = useState<readonly number[]>([]);
  const [check, setCheck] = useState<TimetableCheck>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  // Edits not saved yet: replacing the draft asks first.
  const [dirty, setDirty] = useState(false);
  // The line removed last, to put back.
  const [removed, setRemoved] = useState<{ readonly line: TimetableLine; readonly at: number }>();
  const confirm = useConfirm();
  const replaceDraft = async (): Promise<boolean> =>
    !dirty ||
    confirm({
      message: t(CommonKey.timetableDiscardConfirm),
      action: t(CommonKey.timetableDiscard),
    });

  const reload = () => api.timetables().then(setSaved, () => setSaved([]));
  /** The pilot's own; those that come with the app are shown as boards. */
  const own = useMemo(() => saved.filter((item) => !item.builtIn), [saved]);
  useEffect(() => {
    void reload();
  }, []);
  // The picture is shown from memory only; let it go with the card.
  useEffect(
    () => () => {
      if (picture !== undefined) URL.revokeObjectURL(picture);
    },
    [picture],
  );

  const findings = useMemo(() => {
    const byLine = new Map<number, TimetableFinding[]>();
    for (const finding of check?.findings ?? []) {
      byLine.set(finding.line, [...(byLine.get(finding.line) ?? []), finding]);
    }
    return byLine;
  }, [check]);

  const change = (next: Partial<TimetableDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setCheck(undefined);
    setNote(undefined);
    setDirty(true);
  };
  const removeLine = (index: number) => {
    const line = draft.lines[index];
    if (line !== undefined) setRemoved({ line, at: index });
    change({ lines: draft.lines.filter((_, at) => at !== index) });
  };
  const restoreLine = () => {
    if (removed === undefined) return;
    const lines = [...draft.lines];
    lines.splice(Math.min(removed.at, lines.length), 0, removed.line);
    change({ lines });
    setRemoved(undefined);
  };
  const changeLine = (index: number, next: Partial<TimetableLine>) =>
    change({
      lines: draft.lines.map((line, at) => (at === index ? { ...line, ...next } : line)),
    });

  /** An airport board's lines leave from its airport unless they name another. */
  const filled = (): TimetableDraft => {
    const ident = orNull(origin.ident.trim().toUpperCase());
    return {
      ...draft,
      title: draft.title.trim(),
      lines: draft.lines
        .filter((line) => line.to.trim() !== '')
        .map((line) =>
          line.from.trim() === '' && draft.layout === TimetableLayout.airportBoard
            ? { ...line, from: origin.city.trim(), fromIdent: line.fromIdent ?? ident }
            : line,
        ),
    };
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };
  const send = (save: boolean) =>
    run(async () => {
      const answer = await api.checkTimetable(filled(), save);
      setCheck(answer);
      setDraft({ ...answer.timetable });
      if (save) {
        setNote(t(CommonKey.timetableSaved, { title: answer.timetable.title }));
        setDirty(false);
        await reload();
      }
    });
  const open = (id: string) =>
    run(async () => {
      if (id === '' || !(await replaceDraft())) return;
      const timetable = await api.timetable(id);
      setDraft({ ...timetable });
      setOrigin({ city: '', ident: '' });
      setCheck(undefined);
      setNote(undefined);
      setDirty(false);
      setRemoved(undefined);
    });
  const readCsv = async () => {
    const read = parseTimetableCsv(csv);
    setCsvSkipped(read.skippedLines);
    if (read.lines.length > 0 && (await replaceDraft())) change({ lines: read.lines });
  };
  const downloadCsv = () => {
    const blob = new Blob([timetableCsv(filled().lines)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${draft.title.trim() || 'timetable'}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const cellLabel = (index: number, column: TextColumn | IdentColumn) =>
    `${t(ColumnKeys[column])}, ${t(CommonKey.timetableRow, { n: index + 1 })}`;
  const text = (index: number, column: TextColumn, line: TimetableLine) => (
    <input
      aria-label={cellLabel(index, column)}
      value={line[column] ?? ''}
      onChange={(event) =>
        changeLine(index, {
          [column]:
            column === 'from' || column === 'to' ? event.target.value : orNull(event.target.value),
        })
      }
    />
  );
  const ident = (index: number, column: IdentColumn, line: TimetableLine) => (
    <input
      className="ident"
      aria-label={cellLabel(index, column)}
      value={line[column] ?? ''}
      onChange={(event) =>
        changeLine(index, { [column]: orNull(event.target.value.trim().toUpperCase()) })
      }
    />
  );

  return (
    <>
      <BuiltInTimetableBoards summaries={saved} aircraftClass={aircraftClass} onSaved={onSaved} />
      <details className="airline-own timetable">
        <summary>{t(CommonKey.timetableTitle)}</summary>
        <p className="muted small">{t(CommonKey.timetableIntro)}</p>
        <details>
          <summary>{t(CommonKey.timetableSources)}</summary>
          <p className="muted small">{t(CommonKey.timetableSourcesIntro)}</p>
          <ul className="small">
            {TimetableSources.map((source) => (
              <li key={source.id}>
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.name}
                </a>{' '}
                <span className="muted">({t(CommonKey.timetableSourceBy, { by: source.by })})</span>
                : {t(SourceNoteKeys[source.id])}{' '}
                {source.links.map((link) => (
                  <span key={link.url}>
                    {' · '}
                    <a href={link.url} target="_blank" rel="noreferrer">
                      {link.label}
                    </a>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </details>
        {own.length > 0 && (
          <p>
            <label>
              {t(CommonKey.timetableSavedList)}{' '}
              <select value="" onChange={(event) => void open(event.target.value)}>
                <option value="">…</option>
                {own.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} (
                    {t(CommonKey.timetableCounts, { lines: item.lines, routes: item.routes })})
                  </option>
                ))}
              </select>
            </label>{' '}
            <button
              type="button"
              onClick={() =>
                void replaceDraft().then((ok) => {
                  if (!ok) return;
                  setDraft(emptyDraft);
                  setCheck(undefined);
                  setDirty(false);
                  setRemoved(undefined);
                })
              }
            >
              {t(CommonKey.timetableNew)}
            </button>
          </p>
        )}
        <div className="field-grid timetable-fields">
          <label>
            <span>{t(CommonKey.timetableName)}</span>
            <input
              value={draft.title}
              onChange={(event) => change({ title: event.target.value })}
            />
          </label>
          <label>
            <span>{t(CommonKey.timetableIssuer)}</span>
            <input
              value={draft.issuer ?? ''}
              onChange={(event) => change({ issuer: orNull(event.target.value) })}
            />
          </label>
          <label>
            <span>{t(CommonKey.timetableValidFrom)}</span>
            <input
              value={draft.validFrom ?? ''}
              onChange={(event) => change({ validFrom: orNull(event.target.value) })}
            />
          </label>
          <label>
            <span>{t(CommonKey.timetableValidTo)}</span>
            <input
              value={draft.validTo ?? ''}
              onChange={(event) => change({ validTo: orNull(event.target.value) })}
            />
          </label>
          <label>
            <span>{t(CommonKey.timetableTimeBasis)}</span>
            <select
              value={draft.timeBasis}
              onChange={(event) => change({ timeBasis: event.target.value as TimeBasis })}
            >
              <option value={TimeBasis.unknown}>{t(CommonKey.timetableTimeUnknown)}</option>
              <option value={TimeBasis.local}>{t(CommonKey.timetableTimeLocal)}</option>
              <option value={TimeBasis.moscow}>{t(CommonKey.timetableTimeMoscow)}</option>
            </select>
          </label>
          <label>
            <span>{t(CommonKey.timetableLayout)}</span>
            <select
              value={draft.layout}
              onChange={(event) => change({ layout: event.target.value as TimetableLayout })}
            >
              <option value={TimetableLayout.airportBoard}>
                {t(CommonKey.timetableLayoutBoard)}
              </option>
              <option value={TimetableLayout.advert}>{t(CommonKey.timetableLayoutAdvert)}</option>
              <option value={TimetableLayout.system}>{t(CommonKey.timetableLayoutSystem)}</option>
              <option value={TimetableLayout.flight}>{t(CommonKey.timetableLayoutFlight)}</option>
              <option value={TimetableLayout.text}>{t(CommonKey.timetableLayoutText)}</option>
            </select>
          </label>
          {draft.layout === TimetableLayout.airportBoard && (
            <>
              <label>
                <span>{t(CommonKey.timetableOriginCity)}</span>
                <input
                  value={origin.city}
                  onChange={(event) => setOrigin({ ...origin, city: event.target.value })}
                />
              </label>
              <label>
                <span>{t(CommonKey.timetableOriginIdent)}</span>
                <input
                  className="ident"
                  value={origin.ident}
                  onChange={(event) => setOrigin({ ...origin, ident: event.target.value })}
                />
              </label>
            </>
          )}
          <label>
            <span>{t(CommonKey.timetablePicture)}</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file === undefined) return;
                setPicture(URL.createObjectURL(file));
                change({ pictureName: file.name });
              }}
            />
          </label>
        </div>
        <div className={picture === undefined ? '' : 'timetable-split'}>
          {picture !== undefined && (
            <img className="timetable-picture" src={picture} alt={draft.pictureName ?? ''} />
          )}
          <div className="timetable-grid">
            <table className="small">
              <thead>
                <tr>
                  <th>{t(CommonKey.timetableFrom)}</th>
                  <th>ICAO</th>
                  <th>{t(CommonKey.timetableTo)}</th>
                  <th>ICAO</th>
                  <th>{t(CommonKey.timetableFlight)}</th>
                  <th>{t(CommonKey.timetableAircraft)}</th>
                  <th>{t(CommonKey.timetableDays)}</th>
                  <th>{t(CommonKey.timetableDeparts)}</th>
                  <th>{t(CommonKey.timetableArrives)}</th>
                  <th>{t(CommonKey.timetableFare)}</th>
                  <th>{t(CommonKey.timetableReading)}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {draft.lines.map((line, index) => {
                  const found = findings.get(index);
                  return (
                    // Lines have no id: they are edited in place, by position.
                    <tr key={index} className={found === undefined ? '' : 'timetable-doubt'}>
                      <td>{text(index, 'from', line)}</td>
                      <td>{ident(index, 'fromIdent', line)}</td>
                      <td>{text(index, 'to', line)}</td>
                      <td>{ident(index, 'toIdent', line)}</td>
                      <td>{text(index, 'flightNumber', line)}</td>
                      <td>{text(index, 'aircraft', line)}</td>
                      <td>{text(index, 'days', line)}</td>
                      <td>{text(index, 'departs', line)}</td>
                      <td>{text(index, 'arrives', line)}</td>
                      <td>{text(index, 'fare', line)}</td>
                      <td>
                        <select
                          value={line.reading}
                          onChange={(event) =>
                            changeLine(index, { reading: event.target.value as LineReading })
                          }
                        >
                          <option value={LineReading.sure}>{t(CommonKey.timetableSure)}</option>
                          <option value={LineReading.unsure}>{t(CommonKey.timetableUnsure)}</option>
                          <option value={LineReading.unread}>{t(CommonKey.timetableUnread)}</option>
                        </select>
                        {found !== undefined && (
                          <span className="error">
                            {' '}
                            {found
                              .map((item) =>
                                t(IssueKeys[item.issue], { speed: item.speedKts ?? '' }),
                              )
                              .join(' ')}
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="link"
                          aria-label={`${t(CommonKey.timetableRemoveLine)}, ${t(CommonKey.timetableRow, { n: index + 1 })}`}
                          onClick={() => removeLine(index)}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button type="button" onClick={() => change({ lines: [...draft.lines, emptyLine] })}>
              {t(CommonKey.timetableAddLine)}
            </button>
            {removed !== undefined && (
              <span className="small" role="status">
                {' '}
                <button type="button" className="link" onClick={restoreLine}>
                  {t(CommonKey.timetableRestoreLine)}
                </button>
              </span>
            )}
          </div>
        </div>
        <details>
          <summary>{t(CommonKey.timetableCsv)}</summary>
          <p className="muted small">{t(CommonKey.timetableCsvIntro)}</p>
          <textarea rows={5} value={csv} onChange={(event) => setCsv(event.target.value)} />
          <p>
            <button type="button" disabled={csv.trim() === ''} onClick={() => void readCsv()}>
              {t(CommonKey.timetableCsvRead)}
            </button>{' '}
            <button type="button" onClick={downloadCsv}>
              {t(CommonKey.timetableCsvDownload)}
            </button>
            {csvSkipped.length > 0 && (
              <span className="muted small">
                {' '}
                {t(CommonKey.airlinesOwnSkipped, { lines: csvSkipped.join(', ') })}
              </span>
            )}
          </p>
        </details>
        <p>
          <button
            type="button"
            disabled={busy || draft.title.trim() === ''}
            onClick={() => void send(false)}
          >
            {t(CommonKey.timetableCheck)}
          </button>{' '}
          <button
            type="button"
            className="primary"
            disabled={busy || draft.title.trim() === ''}
            onClick={() => void send(true)}
          >
            {t(CommonKey.timetableSave)}
          </button>
        </p>
        {error !== undefined && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        {note !== undefined && (
          <p className="installed small" role="status">
            {note}
          </p>
        )}
        {check !== undefined && (
          <>
            <p className="small">
              {check.findings.length === 0
                ? t(CommonKey.timetableAllGood)
                : t(CommonKey.timetableToCheck, { count: findings.size })}{' '}
              {t(CommonKey.timetableRoutes, { count: check.routes.length })}{' '}
              {t(check.saved ? CommonKey.timetableTimesSaved : CommonKey.timetableTimesUnsaved)}
            </p>
            {check.routes.length > 0 && (
              <AirlineTourPlanner
                routes={check.routes}
                hubs={[]}
                mode="current"
                aircraftClass={aircraftClass}
                onSaved={onSaved}
                name={check.timetable.title}
                source={check.source}
                timetableId={check.saved ? check.timetable.id : undefined}
              />
            )}
          </>
        )}
      </details>
    </>
  );
}

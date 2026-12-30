import React from 'react';
import type { GuidedStaffSystem } from '../types/omr.ts';

interface StaffBraceSvgProps {
  type: 'grand-staff' | 'bracket' | 'accolade';
  colorClassName?: string;
}

/**
 * Renders a crisp vertical curly brace (`{`), square bracket (`[`), or thin accolade bar
 * stretching smoothly across all grouped staff rows in side-panel lists, mirroring the score.
 */
export const StaffGroupBraceGutter: React.FC<StaffBraceSvgProps> = ({
  type,
  colorClassName,
}) => {
  if (type === 'grand-staff') {
    return (
      <div
        className="relative w-3.5 shrink-0 self-stretch select-none"
        aria-hidden="true"
      >
        <div className="absolute inset-x-0 inset-y-0.5 flex items-stretch justify-center pointer-events-none">
          <svg
            viewBox="0 0 12 100"
            preserveAspectRatio="none"
            className={`w-3 h-full ${colorClassName ?? 'text-blue-600'}`}
          >
            <path
              d="M10.5 1.5 C5 1.5, 6 12, 6 28 L6 38 C6 45, 4 48.5, 1.5 50 C4 51.5, 6 55, 6 62 L6 72 C6 88, 5 98.5, 10.5 98.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    );
  }
  if (type === 'bracket') {
    return (
      <div
        className="relative w-3.5 shrink-0 self-stretch select-none"
        aria-hidden="true"
      >
        <div className="absolute inset-x-0 inset-y-0.5 flex items-stretch justify-center pointer-events-none">
          <svg
            viewBox="0 0 12 100"
            preserveAspectRatio="none"
            className={`w-3 h-full ${colorClassName ?? 'text-slate-700'}`}
          >
            <path
              d="M10.5 1.5 L4.5 1.5 L4.5 98.5 L10.5 98.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="square"
              strokeLinejoin="miter"
            />
          </svg>
        </div>
      </div>
    );
  }
  return (
    <div
      className="relative w-3.5 shrink-0 self-stretch select-none"
      aria-hidden="true"
    >
      <div className="absolute inset-x-0 inset-y-1 flex items-stretch justify-center pointer-events-none">
        <div className={`w-0.5 rounded-full ${colorClassName ?? 'bg-slate-400'}`} />
      </div>
    </div>
  );
};

interface GroupedAccolade<T extends GuidedStaffSystem> {
  key: string;
  accoladeIndex: number;
  systems: T[];
  subgroups: Array<{
    key: string;
    kind: 'grand-staff' | 'bracket' | 'accolade' | 'single';
    systems: T[];
  }>;
}

function groupSystemsForDisplay<T extends GuidedStaffSystem>(
  systems: T[]
): GroupedAccolade<T>[] {
  const ordered = [...systems].sort(
    (a, b) => (a.accoladeIndex ?? 0) - (b.accoladeIndex ?? 0) || a.leftTopY - b.leftTopY
  );
  const accMap = new Map<number, T[]>();
  let fallbackAcc = 1;
  for (const sys of ordered) {
    const acc = sys.accoladeIndex ?? fallbackAcc++;
    const list = accMap.get(acc) ?? [];
    list.push(sys);
    accMap.set(acc, list);
  }

  const result: GroupedAccolade<T>[] = [];
  for (const [accIdx, list] of Array.from(accMap.entries()).sort((a, b) => a[0] - b[0])) {
    const sorted = [...list].sort(
      (a, b) => (a.trackIndex ?? 0) - (b.trackIndex ?? 0) || a.leftTopY - b.leftTopY
    );
    const subgroups: GroupedAccolade<T>['subgroups'] = [];
    for (let i = 0; i < sorted.length; ) {
      const cur = sorted[i];
      if (cur.grandStaffGroupId) {
        const gsId = cur.grandStaffGroupId;
        const members = [cur];
        let j = i + 1;
        while (j < sorted.length && sorted[j].grandStaffGroupId === gsId) {
          members.push(sorted[j]);
          j++;
        }
        subgroups.push({
          key: `gs-${gsId}`,
          kind: members.length >= 2 ? 'grand-staff' : 'single',
          systems: members,
        });
        i = j;
      } else if (cur.staffGroupType === 'bracket' || cur.staffGroupType === 'system') {
        const gType = cur.staffGroupType;
        const members = [cur];
        let j = i + 1;
        while (
          j < sorted.length &&
          !sorted[j].grandStaffGroupId &&
          sorted[j].staffGroupType === gType
        ) {
          members.push(sorted[j]);
          j++;
        }
        subgroups.push({
          key: `${gType === 'bracket' ? 'br' : 'sy'}-${accIdx}-${i}`,
          kind: members.length >= 2 ? (gType === 'bracket' ? 'bracket' : 'accolade') : 'single',
          systems: members,
        });
        i = j;
      } else {
        subgroups.push({
          key: `sg-${cur.id}`,
          kind: 'single',
          systems: [cur],
        });
        i++;
      }
    }

    result.push({
      key: `acc-${accIdx}`,
      accoladeIndex: accIdx,
      systems: sorted,
      subgroups,
    });
  }
  return result;
}

export interface GroupedStaffListProps<T extends GuidedStaffSystem> {
  systems: T[];
  className?: string;
  showAccoladeLabels?: boolean;
  accoladeCountsByIndex?: Map<number, number>;
  renderRow: (sys: T, indexInAll: number) => React.ReactNode;
}

/**
 * SSOT side-panel staff list that visually mirrors score accolades (`A1`),
 * curly braces (`{` grand-staff), and square brackets (`[` choir/ensemble bracket).
 */
export function GroupedStaffList<T extends GuidedStaffSystem>({
  systems,
  className = 'space-y-1.5 pr-0.5',
  showAccoladeLabels = false,
  accoladeCountsByIndex,
  renderRow,
}: GroupedStaffListProps<T>) {
  const indexById = new Map<string, number>();
  systems.forEach((s, idx) => indexById.set(s.id, idx));
  const groups = groupSystemsForDisplay(systems);

  return (
    <div className={className}>
      {groups.map((grp) => {
        const hasMultipleSubgroups = grp.subgroups.length > 1 && grp.systems.length >= 2;
        const showAnyGutter = hasMultipleSubgroups || grp.subgroups.some((sg) => sg.kind !== 'single');
        const totalInAccolade = accoladeCountsByIndex?.get(grp.accoladeIndex) ?? grp.systems.length;
        const accLabel = totalInAccolade >= 2 ? `A${grp.accoladeIndex}` : `Z${grp.accoladeIndex}`;

        const body = (
          <div className="flex-1 min-w-0 space-y-1">
            {grp.subgroups.map((sg) => {
              if (sg.kind === 'grand-staff' || sg.kind === 'bracket' || sg.kind === 'accolade') {
                return (
                  <div key={sg.key} className="flex items-stretch gap-0.5">
                    <StaffGroupBraceGutter type={sg.kind} />
                    <div className="flex-1 min-w-0 space-y-1">
                      {sg.systems.map((sys) => (
                        <React.Fragment key={sys.id}>
                          {renderRow(sys, indexById.get(sys.id) ?? 0)}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              }
              return (
                <div key={sg.key} className="flex items-stretch gap-0.5">
                  {showAnyGutter && <div className="w-3.5 shrink-0" aria-hidden="true" />}
                  <div className="flex-1 min-w-0">
                    {renderRow(sg.systems[0], indexById.get(sg.systems[0].id) ?? 0)}
                  </div>
                </div>
              );
            })}
          </div>
        );

        const groupedContent = hasMultipleSubgroups ? (
          <div className="flex-1 min-w-0 flex items-stretch gap-0.5">
            <StaffGroupBraceGutter type="accolade" colorClassName="bg-slate-300" />
            {body}
          </div>
        ) : (
          body
        );

        if (showAccoladeLabels) {
          return (
            <div key={grp.key} className="flex items-stretch gap-1">
              <span className="font-mono text-[11px] font-semibold text-slate-700 shrink-0 tabular-nums self-center min-w-[1.45rem]">
                {accLabel}
              </span>
              {groupedContent}
            </div>
          );
        }

        return (
          <div key={grp.key} className={hasMultipleSubgroups ? 'flex items-stretch gap-0.5' : undefined}>
            {hasMultipleSubgroups ? (
              <>
                <StaffGroupBraceGutter type="accolade" colorClassName="bg-slate-300" />
                {body}
              </>
            ) : (
              body
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface GroupedTrackListProps<T extends GuidedStaffSystem> {
  tracks: Array<[number, T[]]>;
  className?: string;
  renderRow: (trackNum: number, trackSystems: T[], rowIndex: number) => React.ReactNode;
}

/**
 * Side-panel track list (e.g. Chord/Lyric staff toggles) that spans `{` or `[`
 * cleanly across all tracks connected by a grand-staff brace or ensemble bracket.
 */
export function GroupedTrackList<T extends GuidedStaffSystem>({
  tracks,
  className = 'space-y-1 pr-0.5',
  renderRow,
}: GroupedTrackListProps<T>) {
  const sharesGrandStaff = (a: T[], b: T[]): boolean => {
    const aIds = new Set(
      a.map((s) => s.grandStaffGroupId).filter((id): id is string => Boolean(id))
    );
    if (aIds.size === 0) return false;
    return b.some((s) => Boolean(s.grandStaffGroupId && aIds.has(s.grandStaffGroupId)));
  };

  const hasBracketRole = (list: T[]): boolean =>
    list.some((s) => s.staffGroupType === 'bracket' && !s.grandStaffGroupId);

  const hasSystemRole = (list: T[]): boolean =>
    list.some((s) => s.staffGroupType === 'system' && !s.grandStaffGroupId);

  const subgroups: Array<{
    key: string;
    kind: 'grand-staff' | 'bracket' | 'accolade' | 'single';
    entries: Array<[number, T[]]>;
  }> = [];

  for (let i = 0; i < tracks.length; ) {
    const [trackNum, trackSystems] = tracks[i];
    const hasGrand = trackSystems.some((s) => Boolean(s.grandStaffGroupId));
    if (hasGrand) {
      const entries: Array<[number, T[]]> = [[trackNum, trackSystems]];
      let j = i + 1;
      while (j < tracks.length && sharesGrandStaff(entries[entries.length - 1][1], tracks[j][1])) {
        entries.push(tracks[j]);
        j++;
      }
      subgroups.push({
        key: `tr-gs-${trackNum}-${i}`,
        kind: entries.length >= 2 ? 'grand-staff' : 'single',
        entries,
      });
      i = j;
    } else if (hasBracketRole(trackSystems)) {
      const entries: Array<[number, T[]]> = [[trackNum, trackSystems]];
      let j = i + 1;
      while (
        j < tracks.length &&
        !tracks[j][1].some((s) => Boolean(s.grandStaffGroupId)) &&
        hasBracketRole(tracks[j][1])
      ) {
        entries.push(tracks[j]);
        j++;
      }
      subgroups.push({
        key: `tr-br-${trackNum}-${i}`,
        kind: entries.length >= 2 ? 'bracket' : 'single',
        entries,
      });
      i = j;
    } else if (hasSystemRole(trackSystems)) {
      const entries: Array<[number, T[]]> = [[trackNum, trackSystems]];
      let j = i + 1;
      while (
        j < tracks.length &&
        !tracks[j][1].some((s) => Boolean(s.grandStaffGroupId)) &&
        !hasBracketRole(tracks[j][1]) &&
        hasSystemRole(tracks[j][1])
      ) {
        entries.push(tracks[j]);
        j++;
      }
      subgroups.push({
        key: `tr-sy-${trackNum}-${i}`,
        kind: entries.length >= 2 ? 'accolade' : 'single',
        entries,
      });
      i = j;
    } else {
      subgroups.push({
        key: `tr-sg-${trackNum}-${i}`,
        kind: 'single',
        entries: [[trackNum, trackSystems]],
      });
      i++;
    }
  }

  const showAnyGutter = subgroups.some((sg) => sg.kind !== 'single');

  return (
    <div className={className}>
      {subgroups.map((sg) => {
        if (sg.kind === 'grand-staff' || sg.kind === 'bracket' || sg.kind === 'accolade') {
          return (
            <div key={sg.key} className="flex items-stretch gap-0.5">
              <StaffGroupBraceGutter type={sg.kind} />
              <div className="flex-1 min-w-0 space-y-1">
                {sg.entries.map(([trackNum, trackSystems], entryIdx) => (
                  <React.Fragment key={`${trackNum}-${entryIdx}`}>
                    {renderRow(trackNum, trackSystems, entryIdx)}
                  </React.Fragment>
                ))}
              </div>
            </div>
          );
        }
        const [trackNum, trackSystems] = sg.entries[0];
        return (
          <div key={sg.key} className="flex items-stretch gap-0.5">
            {showAnyGutter && <div className="w-3.5 shrink-0" aria-hidden="true" />}
            <div className="flex-1 min-w-0">{renderRow(trackNum, trackSystems, 0)}</div>
          </div>
        );
      })}
    </div>
  );
}

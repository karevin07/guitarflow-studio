import { GuitarSong, ChordDefinition, SongVoicingPlan, TabSection } from '../types';
import { SongFormEntry, formFromStored, formToStored } from './songForm';

/** Song content only: library metadata must continue to use the info endpoint. */
export interface EditorDocument {
  title: string;
  sections: TabSection[];
  customChords: ChordDefinition[];
  voicingPlan: SongVoicingPlan;
  transposeOffset: number;
  bpm: number | null;
  form: SongFormEntry[];
}

export const cloneDocument = (document: EditorDocument): EditorDocument => structuredClone(document);

export const documentFromSong = (song: GuitarSong): EditorDocument => ({
  title: song.title,
  sections: structuredClone(song.sections),
  customChords: structuredClone(song.customChords ?? []),
  voicingPlan: structuredClone(song.voicingPlan ?? {}),
  transposeOffset: song.transposeOffset ?? 0,
  bpm: song.bpm ?? null,
  form: formFromStored(song.form, song.sections),
});

export const documentPayload = (document: EditorDocument) => ({
  ...document,
  form: formToStored(document.form, document.sections),
});

/** Assigned section IDs and JSON property ordering do not change musical content. */
export const documentFingerprint = (document: EditorDocument): string => {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)])
    );
    return value;
  };
  return JSON.stringify(stable({
    ...documentPayload(document),
    sections: document.sections.map(section => ({
      title: section.title, capo: section.capo, timeSignature: section.timeSignature ?? [4, 4],
      pattern: section.pattern ?? '', measures: section.measures, chords: section.chords, lyrics: section.lyrics,
    })),
  }));
};

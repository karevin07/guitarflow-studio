import { GuitarSong, TabSection } from '../types';
import { createDraftId } from './drafts';

/** Copy only writable fields; identity and timestamps belong to the server. */
export const copySongData = (song: GuitarSong, title: string): Omit<GuitarSong, 'id' | 'lastModified' | 'createdAt'> => structuredClone({
  title: title.trim(), artist: song.artist ?? '', originalKey: song.originalKey ?? '',
  tags: song.tags ?? [], favorite: song.favorite ?? false, melodyRange: song.melodyRange ?? null,
  sections: song.sections.map(section => ({ ...section, id: createDraftId() })),
  customChords: song.customChords, voicingPlan: song.voicingPlan,
  transposeOffset: song.transposeOffset, bpm: song.bpm ?? null, form: song.form ?? [],
});

export const copySection = (section: TabSection): TabSection => structuredClone({
  ...section, id: createDraftId(), title: `${section.title} 副本`,
});

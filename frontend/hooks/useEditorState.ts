import { useState, useMemo, useCallback, useEffect, useReducer, type SetStateAction } from 'react';
import { TabSection, ChordDefinition, SongVoicingPlan } from '../types';
import { api } from '../services/api';
import { detectChordFromColumn, labelChordColumn } from '../services/chordDetector';
import { DEFAULT_TIME_SIGNATURE } from '../constants/practice';
import { SongFormEntry, formFromStored } from '../services/songForm';
import { EditorDocument } from '../services/editorDocument';
import { createEditorHistory, editorHistoryReducer } from '../services/editorHistory';
import { copySection } from '../services/songCopy';

export const createEmptyMeasure = (): string[][] =>
  Array.from({ length: 6 }, () => Array(16).fill('-'));

export const useEditorState = () => {
  const [state, dispatch] = useReducer(editorHistoryReducer, {
    title: '未命名歌曲', sections: [], customChords: [], voicingPlan: {}, transposeOffset: 0, bpm: null, form: [],
  }, createEditorHistory);
  const document = state.entries[state.index];
  const { title: songTitle, sections, customChords, transposeOffset, voicingPlan, bpm, form } = document;
  const history = state.entries;
  const historyIndex = state.index;
  const [globalChords, setGlobalChords] = useState<ChordDefinition[]>([]);
  const changeField = useCallback(<K extends keyof EditorDocument>(field: K, value: SetStateAction<EditorDocument[K]>, group?: string) => {
    dispatch({ type: 'change', now: Date.now(), group, apply: previous => ({
      ...previous, [field]: typeof value === 'function' ? (value as (current: EditorDocument[K]) => EditorDocument[K])(previous[field]) : value,
    }) });
  }, []);
  const setSongTitle = useCallback((value: SetStateAction<string>) => changeField('title', value, 'title'), [changeField]);
  const setSections = useCallback((value: SetStateAction<TabSection[]>) => changeField('sections', value), [changeField]);
  const setCustomChords = useCallback((value: SetStateAction<ChordDefinition[]>) => changeField('customChords', value), [changeField]);
  const setTransposeOffset = useCallback((value: SetStateAction<number>) => changeField('transposeOffset', value), [changeField]);
  const setVoicingPlan = useCallback((value: SetStateAction<SongVoicingPlan>) => changeField('voicingPlan', value), [changeField]);
  const setBpm = useCallback((value: SetStateAction<number | null>) => changeField('bpm', value, 'bpm'), [changeField]);
  const setForm = useCallback((value: SetStateAction<SongFormEntry[]>) => changeField('form', value), [changeField]);

  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const [selection, setSelectionRaw] = useState<{
    sectionId: string;
    measureIdx: number;
    stringIdx: number;
    colIdx: number;
  } | null>(null);
  const [previewChord, setPreviewChord] = useState<ChordDefinition | null>(null);


  useEffect(() => {
    api.fetchGlobalChords()
      .then(setGlobalChords)
      .catch(err => console.error("Failed to load global chords:", err));
  }, []);

  const chordLibrary = useMemo(() => [...globalChords, ...customChords], [globalChords, customChords]);

  // Clear previewChord whenever selection changes so we show the column's real chord
  const setSelection = useCallback(
    (sel: typeof selection) => {
      setSelectionRaw(sel);
      setPreviewChord(null);
    },
    []
  );

  /** Opening another song starts a new history; restoration adds one reversible change. */
  const loadSong = useCallback(
    (title: string, newSections: TabSection[], chords: ChordDefinition[], transpose: number, plan: SongVoicingPlan = {}, songBpm: number | null = null, storedForm: unknown = []) => {
      dispatch({ type: 'load', document: { title, sections: newSections, customChords: chords,
        transposeOffset: transpose, voicingPlan: plan, bpm: songBpm, form: formFromStored(storedForm, newSections) } });
      setActiveSectionId(newSections[0]?.id || '');
      setSelectionRaw(null);
      setPreviewChord(null);
    }, [],
  );
  const restoreDocument = useCallback((value: EditorDocument) => {
    dispatch({ type: 'change', apply: () => value, now: Date.now() });
    setSelectionRaw(null);
  }, []);
  const commitToHistory = useCallback((newSections: TabSection[]) => setSections(newSections), [setSections]);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  const updateLyric = useCallback((sectionId: string, mIdx: number, cIdx: number, text: string) => {
    setSections(prev => {
      const next = prev.map(sec => {
        if (sec.id !== sectionId) return sec;
        const newLyrics = [...sec.lyrics];
        newLyrics[mIdx] = [...newLyrics[mIdx]];
        newLyrics[mIdx][cIdx] = text || null;
        return { ...sec, lyrics: newLyrics };
      });
      return next;
    });
  }, [setSections]);

  /** Set one section's capo, or every section's when sectionId is null. */
  const setCapo = useCallback((sectionId: string | null, fret: number) => {
    setSections(prev => {
      const next = prev.map(sec =>
        sectionId === null || sec.id === sectionId ? { ...sec, capo: fret } : sec
      );
      return next;
    });
  }, [setSections]);

  const setTimeSignature = useCallback((sectionId: string, timeSignature: [number, number]) => {
    setSections(prev => {
      const next = prev.map(sec =>
        sec.id === sectionId ? { ...sec, timeSignature } : sec
      );
      return next;
    });
  }, [setSections]);

  const addMeasure = useCallback((sectionId: string) => {
    setSections(prev => {
      const next = prev.map(sec => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          measures: [...sec.measures, createEmptyMeasure()],
          chords: [...sec.chords, Array(16).fill(null)],
          lyrics: [...sec.lyrics, Array(16).fill(null)],
        };
      });
      return next;
    });
  }, [setSections]);

  const deleteMeasure = useCallback((sectionId: string, mIdx: number) => {
    setSections(prev => {
      const next = prev.map(sec => {
        if (sec.id !== sectionId) return sec;
        if (sec.measures.length <= 1) return sec;
        const newMeasures = [...sec.measures];
        const newChords = [...sec.chords];
        const newLyrics = [...sec.lyrics];
        newMeasures.splice(mIdx, 1);
        newChords.splice(mIdx, 1);
        newLyrics.splice(mIdx, 1);
        return { ...sec, measures: newMeasures, chords: newChords, lyrics: newLyrics };
      });
      return next;
    });
    setSelectionRaw(null);
  }, [setSections]);

  const copyMeasure = useCallback((sectionId: string, mIdx: number) => {
    setSections(prev => {
      const next = prev.map(sec => {
        if (sec.id !== sectionId) return sec;
        const newMeasures = [...sec.measures];
        const newChords = [...sec.chords];
        const newLyrics = [...sec.lyrics];
        newMeasures.splice(mIdx + 1, 0, JSON.parse(JSON.stringify(newMeasures[mIdx])));
        newChords.splice(mIdx + 1, 0, [...newChords[mIdx]]);
        newLyrics.splice(mIdx + 1, 0, [...newLyrics[mIdx]]);
        return { ...sec, measures: newMeasures, chords: newChords, lyrics: newLyrics };
      });
      return next;
    });
  }, [setSections]);

  const clearColumn = useCallback((sectionId: string, mIdx: number, cIdx: number) => {
    setSections(prev => {
      const next = prev.map(sec => {
        if (sec.id !== sectionId) return sec;
        const newMeasures = [...sec.measures];
        const newChords = [...sec.chords];
        const newLyrics = [...sec.lyrics];
        for (let s = 0; s < 6; s++) {
          newMeasures[mIdx][s][cIdx] = '-';
        }
        newChords[mIdx][cIdx] = null;
        newLyrics[mIdx][cIdx] = null;
        return { ...sec, measures: newMeasures, chords: newChords, lyrics: newLyrics };
      });
      return next;
    });
  }, [setSections]);

  const updateSectionTitle = useCallback((sectionId: string, title: string) => {
    setSections(prev => {
      const next = prev.map(sec => (sec.id === sectionId ? { ...sec, title } : sec));
      return next;
    });
  }, [setSections]);

  const deleteSection = useCallback((sectionId: string) => {
    setSections(prev => {
      if (prev.length <= 1) return prev;
      const next = prev.filter(sec => sec.id !== sectionId);
      return next;
    });
  }, [setSections]);

  const moveSection = useCallback((sectionId: string, direction: 'up' | 'down') => {
    setSections(prev => {
      const idx = prev.findIndex(s => s.id === sectionId);
      if (idx < 0) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  }, [setSections]);

  const addSection = useCallback(() => {
    const newId = Math.random().toString(36).slice(2, 11);
    setSections(prev => {
      const next = [
        ...prev,
        {
          id: newId,
          title: 'New Section',
          capo: 0,
          timeSignature: [...DEFAULT_TIME_SIGNATURE] as [number, number],
          measures: [createEmptyMeasure()],
          chords: [Array(16).fill(null)],
          lyrics: [Array(16).fill(null)],
        },
      ];
      return next;
    });
    setActiveSectionId(newId);
  }, [setSections]);

  const insertSectionAfter = useCallback((afterSectionId: string, section: Omit<TabSection, 'id'>) => {
    const newId = Math.random().toString(36).slice(2, 11);
    setSections(prev => {
      const index = prev.findIndex(candidate => candidate.id === afterSectionId);
      const next = [...prev];
      next.splice(index < 0 ? prev.length : index + 1, 0, { ...section, id: newId });
      return next;
    });
    setActiveSectionId(newId);
    return newId;
  }, [setSections]);

  const duplicateSection = useCallback((sectionId: string) => {
    const source = sections.find(section => section.id === sectionId);
    if (!source) return;
    const copy = copySection(source);
    setSections(previous => {
      const index = previous.findIndex(section => section.id === sectionId);
      return index < 0 ? previous : [...previous.slice(0, index + 1), copy, ...previous.slice(index + 1)];
    });
    setActiveSectionId(copy.id);
    setSelectionRaw(null);
  }, [sections, setSections]);

  const applyChordToColumn = useCallback(
    (sectionId: string, mIdx: number, cIdx: number, chord: ChordDefinition) => {
      setSections(prev => {
        const next = prev.map(sec => {
          if (sec.id !== sectionId) return sec;
          const newMeasures = [...sec.measures];
          const newChords = [...sec.chords];
          chord.frets.forEach((fret, sIdx) => {
            newMeasures[mIdx][sIdx][cIdx] = fret === null ? '-' : fret.toString();
          });
          newChords[mIdx][cIdx] = chord.name;
          return { ...sec, measures: newMeasures, chords: newChords };
        });
        return next;
      });
    },
    [setSections]
  );

  const handleChordNameChange = useCallback(
    (sectionId: string, mIdx: number, cIdx: number, name: string) => {
      setSections(prev => {
        const next = prev.map(sec => {
          if (sec.id !== sectionId) return sec;
          const newChords = [...sec.chords];
          newChords[mIdx] = [...newChords[mIdx]];
          newChords[mIdx][cIdx] = name || null;
          const foundChord = chordLibrary.find(c => c.name.toLowerCase() === name.toLowerCase());
          if (foundChord) {
            const newMeasures = [...sec.measures];
            newMeasures[mIdx] = [...newMeasures[mIdx]];
            foundChord.frets.forEach((fret, sIdx) => {
              newMeasures[mIdx][sIdx] = [...newMeasures[mIdx][sIdx]];
              newMeasures[mIdx][sIdx][cIdx] = fret === null ? '-' : fret.toString();
            });
            return { ...sec, chords: newChords, measures: newMeasures };
          }
          return { ...sec, chords: newChords };
        });
        return next;
      });
    },
    [setSections, chordLibrary]
  );

  /** Set the accompaniment pattern of one section, or of every section when sectionId is null. */
  const setSectionPattern = useCallback((sectionId: string | null, pattern: string) => {
    setSections(prev => {
      const next = prev.map(sec => (sectionId === null || sec.id === sectionId ? { ...sec, pattern } : sec));
      return next;
    });
  }, [setSections]);

  /** Set only the chord symbol at a column; unlike handleChordNameChange it never writes tab frets. */
  const setChordName = useCallback(
    (sectionId: string, mIdx: number, cIdx: number, name: string | null) => {
      setSections(prev => {
        const section = prev.find(sec => sec.id === sectionId);
        const current = section?.chords[mIdx]?.[cIdx] ?? null;
        const nextName = name?.trim() || null;
        if (!section || current === nextName) return prev;
        const next = prev.map(sec => {
          if (sec.id !== sectionId) return sec;
          const newChords = [...sec.chords];
          newChords[mIdx] = [...(newChords[mIdx] ?? Array(16).fill(null))];
          newChords[mIdx][cIdx] = nextName;
          return { ...sec, chords: newChords };
        });
        return next;
      });
    },
    [setSections]
  );

  const confirmDetectedChordName = useCallback(
    (sectionId: string, mIdx: number, cIdx: number, name: string) => {
      setSections(prev => {
        const next = labelChordColumn(prev, sectionId, mIdx, cIdx, name);
        if (next.every((section, index) => section === prev[index])) return prev;
        return next;
      });
    },
    [setSections]
  );

  const handleDropChord = useCallback(
    (sectionId: string, mIdx: number, cIdx: number, chordName: string) => {
      const chord = chordLibrary.find(c => c.name === chordName);
      if (chord) applyChordToColumn(sectionId, mIdx, cIdx, chord);
    },
    [chordLibrary, applyChordToColumn]
  );

  const handleChordInput = useCallback(
    (chord: ChordDefinition, currentSelection: typeof selection) => {
      if (!currentSelection) return;
      applyChordToColumn(currentSelection.sectionId, currentSelection.measureIdx, currentSelection.colIdx, chord);
      setPreviewChord(chord);
      setSelectionRaw(prev => {
        if (!prev) return null;
        const nextCol = prev.colIdx + 1;
        return nextCol < 16 ? { ...prev, colIdx: nextCol } : prev;
      });
    },
    [applyChordToColumn]
  );

  const getActiveChord = useCallback(
    (currentSection: TabSection | undefined): ChordDefinition | null => {
      if (previewChord) return previewChord;
      if (selection && currentSection) {
        const { measureIdx, colIdx } = selection;
        const chordName = currentSection.chords[measureIdx]?.[colIdx];
        const columnNotes = currentSection.measures[measureIdx]?.map(str => str[colIdx]);
        if (columnNotes) {
          const detected = detectChordFromColumn(columnNotes, chordLibrary);
          if (detected) return chordName ? { ...detected, name: chordName } : detected;
        }
        if (chordName) return chordLibrary.find(c => c.name === chordName) ?? null;
      }
      return null;
    },
    [previewChord, selection, chordLibrary]
  );

  /** Apply server-assigned IDs to all undo entries without creating a user edit. */
  const reconcileSavedIds = useCallback((submitted: TabSection[], saved: TabSection[]) => {
    const ids: Array<[string, string]> = submitted.flatMap((section, index) => saved[index] ? [[section.id, saved[index].id]] : []);
    const map = new Map(ids);
    dispatch({ type: 'reconcile', ids });
    setActiveSectionId(current => map.get(current) ?? current);
    setSelectionRaw(current => current ? { ...current, sectionId: map.get(current.sectionId) ?? current.sectionId } : null);
  }, []);

  useEffect(() => {
    if (!sections.some(section => section.id === activeSectionId)) setActiveSectionId(sections[0]?.id ?? '');
    if (selection && !sections.some(section => section.id === selection.sectionId && section.measures[selection.measureIdx])) setSelectionRaw(null);
  }, [sections, activeSectionId, selection]);

  return {
    // State
    songTitle, setSongTitle,
    sections, setSections,
    customChords, setCustomChords,
    globalChords, setGlobalChords,
    transposeOffset, setTransposeOffset,
    voicingPlan, setVoicingPlan,
    bpm, setBpm,
    form, setForm,
    activeSectionId, setActiveSectionId,
    selection, setSelection,
    previewChord, setPreviewChord,
    history, historyIndex,
    chordLibrary,
    // Actions
    loadSong, restoreDocument,
    reconcileSavedIds,
    commitToHistory,
    undo, redo,
    updateLyric, setCapo, setTimeSignature, setSectionPattern,
    addMeasure, deleteMeasure, copyMeasure, clearColumn,
    addSection, insertSectionAfter, duplicateSection, updateSectionTitle, deleteSection, moveSection,
    applyChordToColumn,
    handleChordNameChange, setChordName, confirmDetectedChordName, handleDropChord, handleChordInput,
    getActiveChord,
  };
};

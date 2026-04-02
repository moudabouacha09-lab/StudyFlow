import React, { createContext, useContext, useState, type ReactNode } from "react";

export type SetupSubjectDraft = {
  id: string;
  name: string;
  educationSystem: string | null;
  gradeLevel: string | null;
  coefficient: number;
  curriculumSource: "template" | "custom" | "edited-template";
  templateId: number | null;
  curriculum: string;
  notes: string;
  examDate: string;
};

export interface SetupState {
  step: 1 | 2 | 3 | 4;
  subjects: SetupSubjectDraft[];
  currentSubjectIndex: number;
}

type CreateSetupSubjectInput = Omit<SetupSubjectDraft, "id">;

interface SetupContextType {
  setup: SetupState;
  setSetup: React.Dispatch<React.SetStateAction<SetupState>>;
  addSubject: (subject: CreateSetupSubjectInput) => void;
  removeSubject: (subjectId: string) => void;
  updateSubject: (subjectId: string, updates: Partial<CreateSetupSubjectInput>) => void;
  setCurrentSubjectIndex: (index: number) => void;
  goToStep: (step: 1 | 2 | 3 | 4) => void;
  nextStep: () => void;
  previousStep: () => void;
  reset: () => void;
}

const SetupContext = createContext<SetupContextType | undefined>(undefined);

const normalizeName = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const createId = () => `setup-${Math.random().toString(36).slice(2, 10)}`;

export function SetupProvider({ children }: { children: ReactNode }) {
  const [setup, setSetup] = useState<SetupState>({
    step: 1,
    subjects: [],
    currentSubjectIndex: 0,
  });

  const addSubject = (subject: CreateSetupSubjectInput) => {
    const trimmedName = subject.name.trim();
    if (!trimmedName) {
      return;
    }

    setSetup((currentSetup) => {
      const duplicate = currentSetup.subjects.some(
        (existingSubject) =>
          normalizeName(existingSubject.name) === normalizeName(trimmedName) &&
          normalizeName(existingSubject.educationSystem ?? "") ===
            normalizeName(subject.educationSystem ?? "") &&
          normalizeName(existingSubject.gradeLevel ?? "") ===
            normalizeName(subject.gradeLevel ?? ""),
      );

      if (duplicate) {
        return currentSetup;
      }

      return {
        ...currentSetup,
        subjects: [
          ...currentSetup.subjects,
          {
            ...subject,
            id: createId(),
            name: trimmedName,
            coefficient: Math.max(1, subject.coefficient || 1),
            notes: subject.notes ?? "",
            examDate: subject.examDate ?? "",
            curriculum: subject.curriculum ?? "",
            templateId: subject.templateId ?? null,
          },
        ],
      };
    });
  };

  const removeSubject = (subjectId: string) => {
    setSetup((currentSetup) => {
      const nextSubjects = currentSetup.subjects.filter((subject) => subject.id !== subjectId);
      const removedIndex = currentSetup.subjects.findIndex((subject) => subject.id === subjectId);

      return {
        ...currentSetup,
        subjects: nextSubjects,
        currentSubjectIndex:
          nextSubjects.length === 0
            ? 0
            : removedIndex >= 0 && removedIndex <= currentSetup.currentSubjectIndex
              ? Math.max(0, currentSetup.currentSubjectIndex - 1)
              : Math.min(currentSetup.currentSubjectIndex, nextSubjects.length - 1),
      };
    });
  };

  const updateSubject = (subjectId: string, updates: Partial<CreateSetupSubjectInput>) => {
    setSetup((currentSetup) => ({
      ...currentSetup,
      subjects: currentSetup.subjects.map((subject) =>
        subject.id === subjectId
          ? {
              ...subject,
              ...updates,
              name: updates.name !== undefined ? updates.name.trim() : subject.name,
              coefficient:
                updates.coefficient !== undefined
                  ? Math.max(1, updates.coefficient || 1)
                  : subject.coefficient,
              curriculum:
                updates.curriculum !== undefined ? updates.curriculum : subject.curriculum,
              notes: updates.notes !== undefined ? updates.notes ?? "" : subject.notes,
              examDate:
                updates.examDate !== undefined ? updates.examDate ?? "" : subject.examDate,
            }
          : subject,
      ),
    }));
  };

  const setCurrentSubjectIndex = (index: number) => {
    setSetup((currentSetup) => ({
      ...currentSetup,
      currentSubjectIndex: Math.max(
        0,
        Math.min(index, Math.max(currentSetup.subjects.length - 1, 0)),
      ),
    }));
  };

  const goToStep = (step: 1 | 2 | 3 | 4) => {
    setSetup((currentSetup) => ({
      ...currentSetup,
      step,
    }));
  };

  const nextStep = () => {
    setSetup((currentSetup) =>
      currentSetup.step < 4
        ? {
            ...currentSetup,
            step: (currentSetup.step + 1) as 1 | 2 | 3 | 4,
          }
        : currentSetup,
    );
  };

  const previousStep = () => {
    setSetup((currentSetup) =>
      currentSetup.step > 1
        ? {
            ...currentSetup,
            step: (currentSetup.step - 1) as 1 | 2 | 3 | 4,
          }
        : currentSetup,
    );
  };

  const reset = () => {
    setSetup({
      step: 1,
      subjects: [],
      currentSubjectIndex: 0,
    });
  };

  return (
    <SetupContext.Provider
      value={{
        setup,
        setSetup,
        addSubject,
        removeSubject,
        updateSubject,
        setCurrentSubjectIndex,
        goToStep,
        nextStep,
        previousStep,
        reset,
      }}
    >
      {children}
    </SetupContext.Provider>
  );
}

export function useSetup() {
  const context = useContext(SetupContext);
  if (!context) {
    throw new Error("useSetup must be used within SetupProvider");
  }

  return context;
}

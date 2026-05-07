import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as DocumentPicker from "expo-document-picker";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import { type ResourceType, useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppTextInput } from "@/components/app-text-input";
import { AppButton, AppCard, AppSectionHeader, ChoiceChip, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography, uiStyles } from "@/constants/premium-ui";
import { copyPickedFileToStudyFlow } from "@/lib/offline/file-storage";
import {
  GENERAL_RESOURCE_FOLDER,
  RESOURCE_TYPE_OPTIONS,
  buildChapterFolderChoices,
  formatFileSize,
  inferResourceType,
} from "@/lib/study-resources";

type LessonDraft = {
  id: string;
  name: string;
};

type ChapterDraft = {
  id: string;
  name: string;
  lessons: LessonDraft[];
};

const EMPTY_SUBJECT_CHAPTERS: { id: string; name: string; lessons: { id: string; name: string }[] }[] = [];

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

const createLessonDraft = (name = ""): LessonDraft => ({
  id: createId("lesson"),
  name,
});

const createChapterDraft = (name = "", lessons: LessonDraft[] = []): ChapterDraft => ({
  id: createId("chapter"),
  name,
  lessons,
});

const toDrafts = (
  chapters: { id: string; name: string; lessons: { id: string; name: string }[] }[],
): ChapterDraft[] =>
  chapters.map((chapter) => ({
    id: chapter.id,
    name: chapter.name,
    lessons: chapter.lessons.map((lesson) => ({
      id: lesson.id,
      name: lesson.name,
    })),
  }));

export default function SubjectDetailScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ subjectId?: string | string[] }>();
  const {
    isReady,
    getSubjectDetail,
    updateSubjectInfo,
    replaceSubjectStructure,
    toggleLessonCompletion,
    resetSubjectProgress,
    addResource,
    updateResourceChapter,
    deleteResource,
  } = useStudyData();

  const subjectId = useMemo(() => {
    const rawValue = Array.isArray(params.subjectId) ? params.subjectId[0] : params.subjectId;
    return rawValue ?? "";
  }, [params.subjectId]);

  const subject = getSubjectDetail(subjectId);
  const hasSubject = subject !== null;
  const accentColor = getSubjectCardAccent(subject?.name ?? "Subject");
  const subjectName = subject?.name ?? "";
  const subjectCoefficient = subject?.coefficient ?? 1;
  const subjectExamDate = subject?.examDate ?? "";
  const subjectNotes = subject?.notes ?? "";
  const subjectChapters = subject?.chapters ?? EMPTY_SUBJECT_CHAPTERS;
  const [name, setName] = useState("");
  const [coefficient, setCoefficient] = useState("1");
  const [examDate, setExamDate] = useState("");
  const [notes, setNotes] = useState("");
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [resourceType, setResourceType] = useState<ResourceType>("pdf");
  const [resourceChapterId, setResourceChapterId] = useState<string | null>(null);
  const [resourceChapterName, setResourceChapterName] = useState(GENERAL_RESOURCE_FOLDER);
  const [resourceImages, setResourceImages] = useState<string[]>([]);
  const [resourceFileSize, setResourceFileSize] = useState<number | null>(null);
  const [resourceMimeType, setResourceMimeType] = useState<string | null>(null);
  const [resourceNotes, setResourceNotes] = useState("");
  const [subjectNotice, setSubjectNotice] = useState<string | null>(null);
  const [isSavingInfo, setIsSavingInfo] = useState(false);
  const [isSavingStructure, setIsSavingStructure] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resourceActionId, setResourceActionId] = useState<string | null>(null);
  const stackCards = width < 390;

  useEffect(() => {
    if (!hasSubject) {
      return;
    }

    setName(subjectName);
    setCoefficient(String(subjectCoefficient));
    setExamDate(subjectExamDate);
    setNotes(subjectNotes);
    setChapters(toDrafts(subjectChapters));
  }, [hasSubject, subjectChapters, subjectCoefficient, subjectExamDate, subjectName, subjectNotes]);

  const resourceChapterChoices = useMemo(
    () =>
      subjectChapters.length
        ? subjectChapters.map((chapter) => ({ id: chapter.id, name: chapter.name }))
        : [{ id: null, name: GENERAL_RESOURCE_FOLDER }],
    [subjectChapters],
  );

  const resourceAssignmentChoices = useMemo(
    () => buildChapterFolderChoices(subjectChapters, { includeGeneral: true }),
    [subjectChapters],
  );

  useEffect(() => {
    const firstChapter = resourceChapterChoices[0];
    if (!firstChapter) {
      setResourceChapterId(null);
      setResourceChapterName(GENERAL_RESOURCE_FOLDER);
      return;
    }

    setResourceChapterId(firstChapter.id);
    setResourceChapterName(firstChapter.name);
  }, [resourceChapterChoices]);

  const addChapter = () => {
    setChapters((currentValue) => [...currentValue, createChapterDraft("", [])]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const removeChapter = (chapterId: string) => {
    setChapters((currentValue) => currentValue.filter((chapter) => chapter.id !== chapterId));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const updateChapterName = (chapterId: string, value: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId ? { ...chapter, name: value } : chapter,
      ),
    );
  };

  const addLessonToChapter = (chapterId: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId
          ? { ...chapter, lessons: [...chapter.lessons, createLessonDraft("")] }
          : chapter,
      ),
    );
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const updateLessonName = (chapterId: string, lessonId: string, value: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId
          ? {
              ...chapter,
              lessons: chapter.lessons.map((lesson) =>
                lesson.id === lessonId ? { ...lesson, name: value } : lesson,
              ),
            }
          : chapter,
      ),
    );
  };

  const removeLesson = (chapterId: string, lessonId: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId
          ? {
              ...chapter,
              lessons: chapter.lessons.filter((lesson) => lesson.id !== lessonId),
            }
          : chapter,
      ),
    );
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleSaveSubjectInfo = async () => {
    if (!subject) {
      return;
    }

    try {
      setIsSavingInfo(true);
      setSubjectNotice(null);
      await updateSubjectInfo(subject.id, {
        name: name.trim() || subject.name,
        coefficient: Math.max(1, Number(coefficient) || 1),
        notes,
        examDate,
      });
      setSubjectNotice("Subject info saved.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (saveError) {
      setSubjectNotice(
        saveError instanceof Error ? saveError.message : "Could not save subject info.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleSaveStructure = async () => {
    if (!subject) {
      return;
    }

    try {
      setIsSavingStructure(true);
      setSubjectNotice(null);
      await replaceSubjectStructure(
        subject.id,
        chapters.map((chapter) => ({
          id: chapter.id,
          name: chapter.name,
          lessons: chapter.lessons.map((lesson) => ({ id: lesson.id, name: lesson.name })),
        })),
      );
      setSubjectNotice("Study structure saved. Matching lessons kept their progress.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (saveError) {
      setSubjectNotice(
        saveError instanceof Error ? saveError.message : "Could not save the study structure.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingStructure(false);
    }
  };

  const handleResetProgress = async () => {
    if (!subject) {
      return;
    }

    try {
      setIsResetting(true);
      setSubjectNotice(null);
      await resetSubjectProgress(subject.id);
      setSubjectNotice("Progress reset. Chapters, lessons, notes, and resources were kept.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (resetError) {
      setSubjectNotice(
        resetError instanceof Error ? resetError.message : "Could not reset subject progress.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsResetting(false);
    }
  };

  const resetResourceForm = () => {
    const firstChapter = resourceChapterChoices[0];
    setResourceTitle("");
    setResourceUrl("");
    setResourceType("pdf");
    setResourceImages([]);
    setResourceFileSize(null);
    setResourceMimeType(null);
    setResourceNotes("");
    setResourceChapterId(firstChapter?.id ?? null);
    setResourceChapterName(firstChapter?.name ?? GENERAL_RESOURCE_FOLDER);
  };

  const handlePickResourceFile = async () => {
    try {
      const pickerType =
        resourceType === "image"
          ? ["image/*"]
          : resourceType === "audio"
            ? ["audio/*"]
            : resourceType === "video"
              ? ["video/*"]
              : resourceType === "pdf"
                ? ["application/pdf"]
                : ["*/*"];

      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: resourceType === "image",
        type: pickerType,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      const importedAssets = await Promise.all(
        result.assets.map(async (asset) => {
          const copied = await copyPickedFileToStudyFlow(asset.uri, asset.name ?? "resource");
          return {
            localUri: copied.localUri,
            name: asset.name ?? "resource",
            mimeType: asset.mimeType ?? null,
            size: copied.size,
          };
        }),
      );

      const firstAsset = importedAssets[0];
      const inferredType =
        resourceType === "image"
          ? "image"
          : inferResourceType(firstAsset.name || firstAsset.localUri, firstAsset.mimeType, resourceType);
      const totalSize = importedAssets.reduce(
        (sum, asset) => sum + (asset.size ?? 0),
        0,
      );
      const hasKnownSize = importedAssets.some((asset) => asset.size != null);

      setResourceType(inferredType);
      setResourceUrl(firstAsset.localUri);
      setResourceImages(
        inferredType === "image" ? importedAssets.map((asset) => asset.localUri) : [],
      );
      setResourceFileSize(hasKnownSize ? totalSize : null);
      setResourceMimeType(firstAsset.mimeType);

      if (!resourceTitle.trim() && firstAsset.name) {
        setResourceTitle(firstAsset.name.replace(/\.[^/.]+$/, ""));
      }

      setSubjectNotice(
        inferredType === "image" && importedAssets.length > 1
          ? `Saved ${importedAssets.length} images to the selected folder.`
          : hasKnownSize
            ? `Saved to StudyFlow folder (${formatFileSize(totalSize)}).`
            : "Saved to StudyFlow folder.",
      );
    } catch (error) {
      setSubjectNotice(
        error instanceof Error ? error.message : "Could not import the file. Try again.",
      );
    }
  };

  const handleAddResource = async () => {
    if (!subject || !resourceTitle.trim() || !resourceUrl.trim()) {
      return;
    }

    try {
      setResourceActionId("create");
      setSubjectNotice(null);
      await addResource(subject.id, {
        title: resourceTitle.trim(),
        fileUrl: resourceUrl.trim(),
        fileType: resourceType,
        chapterId: resourceChapterId,
        chapterName: resourceChapterName,
        images: resourceImages,
        fileSize: resourceFileSize,
        mimeType: resourceMimeType,
        notes: resourceNotes.trim(),
      });
      resetResourceForm();
      setSubjectNotice(`Resource added to ${resourceChapterName}.`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (addError) {
      setSubjectNotice(
        addError instanceof Error ? addError.message : "Could not add the resource.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setResourceActionId(null);
    }
  };

  if (!isReady) {
    return (
      <AppScreen scroll={false} contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
        </View>
      </AppScreen>
    );
  }

  if (!subject) {
    return (
      <AppScreen scroll={false} contentClassName="justify-center">
        <View style={styles.page}>
          <Text style={typography.appTitle}>Subject not found</Text>
          <Text style={typography.body}>Go back home and select a valid subject workspace.</Text>
          <AppButton label="Back Home" onPress={() => router.replace("/")} />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen>
      <View style={styles.page}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={20} color={premiumColors.indigo} />
          <Text style={styles.backLabel}>Back</Text>
        </Pressable>

        <AppCard accentColor={accentColor}>
          <View style={styles.subjectHeader}>
            <View style={styles.subjectTitleGroup}>
              <Text style={typography.appTitle}>{subject.name}</Text>
              <Text style={typography.body}>
                {subject.chapterCount} chapters, {subject.totalLessons} lessons
              </Text>
            </View>
            <SubjectBadge subjectName={subject.name} label={`Coef ${subject.coefficient}`} />
          </View>

          <View style={uiStyles.progressTrack}>
            <View
              style={[
                uiStyles.progressFill,
                {
                  width: `${Number(subject.averageLessonProgress) || 0}%`,
                  minWidth: Number(subject.averageLessonProgress) > 0 ? 10 : 0,
                  backgroundColor: accentColor,
                },
              ]}
            />
          </View>

          <View style={[styles.statTiles, stackCards && styles.columnStack]}>
            <StatTile label="Coef" value={subject.coefficient} />
            <StatTile
              label="Progress"
              value={`${Math.round(Number(subject.averageLessonProgress) || 0)}%`}
            />
            <StatTile label="Lessons left" value={subject.remainingLessons} />
          </View>

          <View style={styles.metaRow}>
            <Text style={typography.caption}>{subject.completedLessons}/{subject.totalLessons} lessons tracked</Text>
            <Text style={typography.caption}>{subject.resourceCount} resources saved</Text>
            <Text style={typography.caption}>{subject.chapterCount} chapters organized</Text>
          </View>

          <AppButton
            label="Log Study for This Subject"
            icon={<MaterialCommunityIcons name="notebook-edit-outline" size={20} color="#FFFFFF" />}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push({
                pathname: "/study-log",
                params: { subjectId: subject.id },
              });
            }}
          />
        </AppCard>

        <AppCard>
          <AppSectionHeader title="Edit subject info" subtitle="Update the core settings for this subject workspace." />

          <View style={styles.formBlock}>
            <Text style={styles.label}>Subject name</Text>
            <AppTextInput placeholder="Subject name" value={name} onChangeText={setName} />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Coefficient</Text>
            <AppTextInput
              placeholder="Coefficient"
              value={coefficient}
              onChangeText={setCoefficient}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Exam date</Text>
            <AppTextInput
              placeholder="YYYY-MM-DD"
              value={examDate}
              onChangeText={setExamDate}
            />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Subject notes</Text>
            <AppTextInput
              placeholder="Notes, reminders, or important study details"
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={4}
            />
          </View>

          <AppButton
            label={isSavingInfo ? "Saving..." : "Save Subject Info"}
            icon={<MaterialCommunityIcons name="content-save-outline" size={20} color="#FFFFFF" />}
            disabled={isSavingInfo}
            onPress={() => void handleSaveSubjectInfo()}
          />
        </AppCard>

        <AppCard>
          <View style={[styles.sectionTopRow, stackCards && styles.columnStack]}>
            <AppSectionHeader
              title="Chapters and lessons"
              subtitle="Organize your lessons with cards so progress matches what you actually study."
            />
            <AppButton
              label="Add Chapter"
              variant="secondary"
              icon={<MaterialCommunityIcons name="plus-circle-outline" size={20} color={premiumColors.text} />}
              onPress={addChapter}
            />
          </View>

          {chapters.length === 0 ? (
            <AppCard accentColor={accentColor} style={styles.innerCard}>
              <Text style={typography.body}>No chapters yet. Add a chapter and start listing lessons.</Text>
            </AppCard>
          ) : null}

          {chapters.map((chapter, chapterIndex) => (
            <AppCard key={chapter.id} accentColor={accentColor} style={styles.innerCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Chapter {chapterIndex + 1}</Text>
                <AppButton
                  label="Delete"
                  variant="danger"
                  style={styles.inlineDangerButton}
                  textStyle={styles.compactButtonLight}
                  onPress={() => removeChapter(chapter.id)}
                />
              </View>

              <AppTextInput
                placeholder="Chapter title"
                value={chapter.name}
                onChangeText={(value) => updateChapterName(chapter.id, value)}
              />

              <View style={styles.lessonColumn}>
                {chapter.lessons.map((lesson, lessonIndex) => (
                  <AppCard key={lesson.id} accentColor={accentColor} style={styles.lessonCard}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.label}>Lesson {lessonIndex + 1}</Text>
                      <AppButton
                        label="Delete"
                        variant="danger"
                        style={styles.inlineDangerButton}
                        textStyle={styles.compactButtonLight}
                        onPress={() => removeLesson(chapter.id, lesson.id)}
                      />
                    </View>

                    <AppTextInput
                      placeholder="Lesson title"
                      value={lesson.name}
                      onChangeText={(value) => updateLessonName(chapter.id, lesson.id, value)}
                    />
                  </AppCard>
                ))}

                <AppButton
                  label="Add Lesson"
                  variant="secondary"
                  icon={<MaterialCommunityIcons name="plus" size={20} color={premiumColors.text} />}
                  onPress={() => addLessonToChapter(chapter.id)}
                />
              </View>
            </AppCard>
          ))}

          <View style={[styles.actionRow, stackCards && styles.columnStack]}>
            <AppButton
              label={isSavingStructure ? "Saving..." : "Save Structure"}
              icon={<MaterialCommunityIcons name="check-circle-outline" size={20} color="#FFFFFF" />}
              disabled={isSavingStructure}
              style={styles.flexAction}
              onPress={() => void handleSaveStructure()}
            />
            <AppButton
              label={isResetting ? "Resetting..." : "Reset Progress"}
              variant="danger"
              icon={<MaterialCommunityIcons name="restore" size={20} color="#FFFFFF" />}
              disabled={isResetting}
              style={styles.flexAction}
              onPress={() => void handleResetProgress()}
            />
          </View>
        </AppCard>

        {subjectNotice ? (
          <AppCard accentColor={accentColor} style={styles.noticeCard}>
            <Text style={styles.noticeText}>{subjectNotice}</Text>
          </AppCard>
        ) : null}

        <View style={styles.sectionBlock}>
          <AppSectionHeader
            title="Lesson progress"
            subtitle="Each lesson card moves with your saved study logs or manual completion toggles."
          />
          {subject.chapters.map((chapter) => (
            <AppCard key={chapter.id} accentColor={accentColor}>
              <Text style={typography.subjectName}>{chapter.name}</Text>

              {chapter.lessons.map((lesson) => (
                <AppCard key={lesson.id} accentColor={accentColor} style={styles.lessonProgressCard}>
                  <View style={styles.subjectHeader}>
                    <View style={styles.subjectTitleGroup}>
                      <Text style={typography.subjectName}>{lesson.name}</Text>
                      <Text style={typography.body}>
                        {Math.round(Number(lesson.completionPercentage) || 0)}% complete
                      </Text>
                    </View>
                    <AppButton
                      label={lesson.isCompleted ? "Reset" : "Mark done"}
                      variant="secondary"
                      style={styles.compactButton}
                      textStyle={styles.compactButtonText}
                      onPress={async () => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        await toggleLessonCompletion(subject.id, lesson.id);
                      }}
                    />
                  </View>

                  <View style={uiStyles.progressTrack}>
                    <View
                      style={[
                        uiStyles.progressFill,
                        {
                          width: `${Number(lesson.completionPercentage) || 0}%`,
                          backgroundColor: lesson.isCompleted ? premiumColors.success : accentColor,
                        },
                      ]}
                    />
                  </View>
                </AppCard>
              ))}
            </AppCard>
          ))}
        </View>

        <AppCard>
          <AppSectionHeader title="Resources" subtitle="Attach files and links that belong to this subject." />

          <View style={styles.formBlock}>
            <Text style={styles.label}>Chapter folder</Text>
            <View style={styles.chipWrap}>
              {resourceChapterChoices.map((chapter) => (
                <ChoiceChip
                  key={chapter.id ?? chapter.name}
                  label={chapter.name}
                  active={resourceChapterName === chapter.name}
                  onPress={() => {
                    setResourceChapterId(chapter.id);
                    setResourceChapterName(chapter.name);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                />
              ))}
            </View>
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Resource title</Text>
            <AppTextInput placeholder="Resource title" value={resourceTitle} onChangeText={setResourceTitle} />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>File URL or local path</Text>
            <AppTextInput placeholder="File URL or local path" value={resourceUrl} onChangeText={setResourceUrl} />
          </View>

          {resourceType !== "link" ? (
            <AppButton
              label={resourceType === "image" ? "Pick Image Files" : "Pick File"}
              variant="secondary"
              icon={<MaterialCommunityIcons name="paperclip" size={20} color={premiumColors.text} />}
              onPress={() => void handlePickResourceFile()}
            />
          ) : null}

          <View style={styles.chipWrap}>
            {RESOURCE_TYPE_OPTIONS.map((type) => (
              <ChoiceChip
                key={type}
                label={type}
                active={resourceType === type}
                onPress={() => setResourceType(type)}
              />
            ))}
          </View>

          {resourceType === "image" && resourceImages.length > 1 ? (
            <Text style={typography.caption}>{resourceImages.length} images selected for this resource.</Text>
          ) : null}

          {resourceFileSize != null ? (
            <Text style={typography.caption}>Imported size: {formatFileSize(resourceFileSize)}</Text>
          ) : null}

          <View style={styles.formBlock}>
            <Text style={styles.label}>Resource notes</Text>
            <AppTextInput
              placeholder="Resource notes"
              value={resourceNotes}
              onChangeText={setResourceNotes}
              multiline
              numberOfLines={3}
            />
          </View>

          <AppButton
            label={resourceActionId === "create" ? "Adding Resource..." : "Add Resource"}
            icon={<MaterialCommunityIcons name="folder-plus-outline" size={20} color="#FFFFFF" />}
            disabled={
              !resourceTitle.trim() ||
              !resourceUrl.trim() ||
              !resourceChapterName.trim() ||
              resourceActionId === "create"
            }
            onPress={() => void handleAddResource()}
          />

          {subject.resources.length === 0 ? (
            <AppCard accentColor={accentColor} style={styles.innerCard}>
              <Text style={typography.body}>No resources saved yet for this subject.</Text>
            </AppCard>
          ) : (
            subject.resources.map((resource) => (
              <AppCard key={resource.id} accentColor={accentColor} style={styles.innerCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.subjectTitleGroup}>
                    <Text style={typography.subjectName}>{resource.title}</Text>
                    <Text style={typography.body}>
                      {resource.fileType} • {resource.chapterName}
                    </Text>
                  </View>
                  <AppButton
                    label={resourceActionId === resource.id ? "Deleting..." : "Delete"}
                    variant="danger"
                    style={styles.compactButton}
                    textStyle={styles.compactButtonLight}
                    disabled={resourceActionId === resource.id}
                    onPress={async () => {
                      try {
                        setResourceActionId(resource.id);
                        await deleteResource(subject.id, resource.id);
                      } catch (deleteError) {
                        setSubjectNotice(
                          deleteError instanceof Error
                            ? deleteError.message
                            : "Could not delete the resource.",
                        );
                      } finally {
                        setResourceActionId(null);
                      }
                    }}
                  />
                </View>
                <View style={styles.resourceInfoRow}>
                  {resource.fileSize != null ? (
                    <Text style={typography.caption}>{formatFileSize(resource.fileSize)}</Text>
                  ) : null}
                  {resource.fileType === "image" && resource.images.length > 1 ? (
                    <Text style={typography.caption}>{resource.images.length} images</Text>
                  ) : null}
                </View>
                {resource.notes ? <Text style={typography.body}>{resource.notes}</Text> : null}
                <Text numberOfLines={2} style={typography.caption}>
                  {resource.fileUrl}
                </Text>
                <View style={styles.chipWrap}>
                  {resourceAssignmentChoices.map((chapter) => (
                    <ChoiceChip
                      key={`${resource.id}-${chapter.id ?? chapter.name}`}
                      label={chapter.name}
                      active={resource.chapterName === chapter.name}
                      disabled={
                        resourceActionId === resource.id || resourceActionId === `move:${resource.id}`
                      }
                      onPress={async () => {
                        if (resource.chapterName === chapter.name) {
                          return;
                        }

                        try {
                          setResourceActionId(`move:${resource.id}`);
                          await updateResourceChapter(subject.id, resource.id, {
                            id: chapter.id,
                            name: chapter.name,
                          });
                          setSubjectNotice(`Moved "${resource.title}" to ${chapter.name}.`);
                        } catch (moveError) {
                          setSubjectNotice(
                            moveError instanceof Error
                              ? moveError.message
                              : "Could not move the resource.",
                          );
                        } finally {
                          setResourceActionId(null);
                        }
                      }}
                    />
                  ))}
                </View>
              </AppCard>
            ))
          )}
        </AppCard>

        <View style={styles.sectionBlock}>
          <AppSectionHeader
            title="Study history"
            subtitle="Recent saved sessions for this subject stay here for quick review."
          />
          {subject.studyHistory.length === 0 ? (
            <AppCard>
              <Text style={typography.body}>No study logs yet for this subject.</Text>
            </AppCard>
          ) : (
            subject.studyHistory.slice(0, 8).map((log) => (
              <AppCard key={log.id} accentColor={accentColor}>
                <Text style={typography.subjectName}>{log.lessonName ?? "General study log"}</Text>
                <Text style={typography.body}>{log.entry}</Text>
                <Text style={typography.caption}>
                  {log.status} • +{Math.round(Number(log.progressUpdate) || 0)}% on {new Date(log.createdAt).toLocaleDateString()}
                </Text>
              </AppCard>
            ))
          )}
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  backLabel: {
    color: premiumColors.indigo,
    fontSize: 15,
    fontWeight: "700",
  },
  subjectHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  subjectTitleGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  statTiles: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  formBlock: {
    gap: spacing.sm,
  },
  label: {
    ...typography.statLabel,
  },
  sectionTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  columnStack: {
    flexDirection: "column",
  },
  innerCard: {
    backgroundColor: premiumColors.surfaceMuted,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  lessonColumn: {
    gap: spacing.sm,
  },
  lessonCard: {
    backgroundColor: premiumColors.surface,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexAction: {
    flex: 1,
  },
  noticeText: {
    color: premiumColors.indigo,
    fontSize: 14,
    fontWeight: "700",
  },
  noticeCard: {
    backgroundColor: premiumColors.surfaceMuted,
  },
  sectionBlock: {
    gap: spacing.md,
  },
  lessonProgressCard: {
    backgroundColor: premiumColors.surfaceMuted,
  },
  compactButton: {
    minHeight: 42,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  inlineDangerButton: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  compactButtonText: {
    fontSize: 13,
    fontWeight: "700",
  },
  compactButtonLight: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  resourceInfoRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});

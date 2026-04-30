import NetInfo from "@react-native-community/netinfo";
import React, { useEffect, useMemo, useState } from "react";
import * as FileSystem from "expo-file-system/legacy";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as IntentLauncher from "expo-intent-launcher";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppTextInput } from "@/components/app-text-input";
import { AppButton, AppCard, AppSectionHeader, ChoiceChip, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";
import {
  ALL_FILES_FOLDER,
  GENERAL_RESOURCE_FOLDER,
  LARGE_VIDEO_THRESHOLD_BYTES,
  buildChapterFolderChoices,
  formatFileSize,
  getResourceImageUris,
  isAudioResource,
  isImageResource,
  isPdfResource,
  isVideoResource,
  normalizeResourceFileUri,
} from "@/lib/study-resources";

const formatGroupLabel = (value: Date) =>
  value.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

async function openLocalResource(fileUrl: string, mimeType?: string | null) {
  const fileUri = normalizeResourceFileUri(fileUrl);

  if (Platform.OS === "android") {
    const contentUri = fileUri.startsWith("content://")
      ? fileUri
      : await FileSystem.getContentUriAsync(fileUri);

    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      flags: 1,
      type: mimeType ?? undefined,
    });
    return;
  }

  await Linking.openURL(fileUri);
}

export default function StudySpaceScreen() {
  const router = useRouter();
  const { isReady, subjectsOverview, resourceLibrary } = useStudyData();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedFolderName, setSelectedFolderName] = useState(ALL_FILES_FOLDER);
  const [searchQuery, setSearchQuery] = useState("");
  const [spaceNotice, setSpaceNotice] = useState<string | null>(null);

  const selectedSubject = useMemo(
    () => subjectsOverview.find((subject) => subject.id === selectedSubjectId) ?? null,
    [selectedSubjectId, subjectsOverview],
  );

  useEffect(() => {
    setSelectedFolderName(ALL_FILES_FOLDER);
  }, [selectedSubjectId]);

  const folderChoices = useMemo(() => {
    if (!selectedSubject) {
      return [];
    }

    return buildChapterFolderChoices(selectedSubject.chapters, {
      includeAllFiles: true,
      includeGeneral:
        selectedSubject.chapters.length === 0 ||
        selectedSubject.resources.some((resource) => resource.chapterName === GENERAL_RESOURCE_FOLDER),
    });
  }, [selectedSubject]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!selectedSubject) {
      return counts;
    }

    counts.set(ALL_FILES_FOLDER, selectedSubject.resources.length);
    selectedSubject.resources.forEach((resource) => {
      counts.set(resource.chapterName, (counts.get(resource.chapterName) ?? 0) + 1);
    });

    return counts;
  }, [selectedSubject]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredResources = useMemo(
    () =>
      resourceLibrary.filter((resource) => {
        if (selectedSubjectId && resource.subjectId !== selectedSubjectId) {
          return false;
        }

        if (
          selectedSubject &&
          selectedFolderName !== ALL_FILES_FOLDER &&
          resource.chapterName !== selectedFolderName
        ) {
          return false;
        }

        if (!normalizedSearch) {
          return true;
        }

        return resource.title.toLowerCase().includes(normalizedSearch);
      }),
    [normalizedSearch, resourceLibrary, selectedFolderName, selectedSubject, selectedSubjectId],
  );

  const groupedResources = useMemo(() => {
    const groups = new Map<string, typeof filteredResources>();

    filteredResources.forEach((resource) => {
      const key = formatGroupLabel(new Date(resource.createdAt));
      const currentResources = groups.get(key) ?? [];
      currentResources.push(resource);
      groups.set(key, currentResources);
    });

    return Array.from(groups.entries());
  }, [filteredResources]);

  const recentResources = useMemo(() => {
    if (!selectedSubject) {
      return [];
    }

    return [...selectedSubject.resources]
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
      .slice(0, 3)
      .map((resource) => ({
        ...resource,
        subjectId: selectedSubject.id,
        subjectName: selectedSubject.name,
      }));
  }, [selectedSubject]);

  const handleOpenResource = async (resource: (typeof filteredResources)[number]) => {
    try {
      setSpaceNotice(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      const isRemote = /^https?:\/\//i.test(resource.fileUrl);
      if (isRemote) {
        const networkState = await NetInfo.fetch();
        if (!networkState.isConnected || networkState.isInternetReachable === false) {
          setSpaceNotice("Network error");
          return;
        }
      }

      if (isImageResource(resource)) {
        router.push({
          pathname: "/resource-viewer" as never,
          params: {
            type: "image",
            title: resource.title,
            uris: JSON.stringify(getResourceImageUris(resource)),
          } as never,
        });
        return;
      }

      if (isAudioResource(resource)) {
        router.push({
          pathname: "/resource-viewer" as never,
          params: {
            type: "audio",
            title: resource.title,
            uri: isRemote ? resource.fileUrl : normalizeResourceFileUri(resource.fileUrl),
          } as never,
        });
        return;
      }

      if (isVideoResource(resource)) {
        if (!isRemote && resource.fileSize != null && resource.fileSize > LARGE_VIDEO_THRESHOLD_BYTES) {
          await openLocalResource(resource.fileUrl, resource.mimeType ?? "video/*");
          return;
        }

        router.push({
          pathname: "/resource-viewer" as never,
          params: {
            type: "video",
            title: resource.title,
            uri: isRemote ? resource.fileUrl : normalizeResourceFileUri(resource.fileUrl),
          } as never,
        });
        return;
      }

      if (isRemote) {
        await Linking.openURL(resource.fileUrl);
        return;
      }

      await openLocalResource(
        resource.fileUrl,
        isPdfResource(resource) ? "application/pdf" : resource.mimeType,
      );
    } catch (error) {
      if (isPdfResource(resource)) {
        Alert.alert("No PDF app found", "Please install a PDF reader app");
        return;
      }

      setSpaceNotice(error instanceof Error ? error.message : "Could not open this resource.");
    }
  };

  if (!isReady) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen scroll={false} horizontalPadding={0} topPadding={0} contentStyle={styles.screenContent}>
      <FlatList
        data={groupedResources}
        keyExtractor={([groupLabel]) => groupLabel}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.page}>
            <AppSectionHeader
              title="Study Space"
              subtitle="Browse chapter folders, search files, and open images, audio, video, PDFs, and documents from one library."
            />

            <AppCard>
              <Text style={typography.statLabel}>Search by title</Text>
              <AppTextInput
                placeholder="Search files across Study Space"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </AppCard>

            <AppCard>
              <Text style={typography.statLabel}>Filter by subject</Text>
              <View style={styles.filterRow}>
                <ChoiceChip
                  label="All subjects"
                  active={selectedSubjectId === null}
                  onPress={() => setSelectedSubjectId(null)}
                />

                <FlatList
                  data={subjectsOverview}
                  keyExtractor={(item) => item.id}
                  numColumns={2}
                  scrollEnabled={false}
                  columnWrapperStyle={styles.filterColumns}
                  contentContainerStyle={styles.subjectFilterList}
                  renderItem={({ item }) => (
                    <ChoiceChip
                      label={item.name}
                      active={selectedSubjectId === item.id}
                      style={styles.filterChip}
                      onPress={() => setSelectedSubjectId(item.id)}
                    />
                  )}
                />
              </View>
            </AppCard>

            {selectedSubject ? (
              <AppCard>
                <View style={styles.sectionRow}>
                  <Text style={typography.statLabel}>Chapter folders</Text>
                  <Text style={typography.caption}>{selectedSubject.resources.length} files</Text>
                </View>

                <View style={styles.folderGrid}>
                  {folderChoices.map((folder) => {
                    const isActive = selectedFolderName === folder.name || folder.id === selectedFolderName;
                    const count =
                      folder.id === ALL_FILES_FOLDER
                        ? folderCounts.get(ALL_FILES_FOLDER) ?? 0
                        : folderCounts.get(folder.name) ?? 0;

                    return (
                      <Pressable
                        key={folder.id ?? folder.name}
                        onPress={() =>
                          setSelectedFolderName(
                            folder.id === ALL_FILES_FOLDER ? ALL_FILES_FOLDER : folder.name,
                          )
                        }
                        style={({ pressed }) => [pressed && styles.pressedCard, styles.folderCardWrapper]}
                      >
                        <AppCard style={[styles.folderCard, isActive && styles.folderCardActive]}>
                          <MaterialCommunityIcons
                            name={folder.id === ALL_FILES_FOLDER ? "folder-multiple-outline" : "folder-outline"}
                            size={24}
                            color={isActive ? premiumColors.indigo : premiumColors.text}
                          />
                          <Text numberOfLines={1} style={styles.folderTitle}>
                            {folder.name}
                          </Text>
                          <Text style={typography.caption}>{count} file{count === 1 ? "" : "s"}</Text>
                        </AppCard>
                      </Pressable>
                    );
                  })}
                </View>
              </AppCard>
            ) : (
              <AppCard>
                <MaterialCommunityIcons name="folder-search-outline" size={30} color={premiumColors.indigo} />
                <Text style={typography.sectionHeader}>Select a subject to browse chapter folders</Text>
                <Text style={typography.body}>
                  Choose a subject above to see its chapter folders, recent files, and organized resources.
                </Text>
              </AppCard>
            )}

            {selectedSubject && recentResources.length > 0 ? (
              <AppCard>
                <View style={styles.sectionRow}>
                  <Text style={typography.statLabel}>Recent files</Text>
                  <Text style={typography.caption}>Last 3 added</Text>
                </View>
                <View style={styles.recentList}>
                  {recentResources.map((resource) => (
                    <Pressable
                      key={resource.id}
                      onPress={() => void handleOpenResource(resource)}
                      style={({ pressed }) => [pressed && styles.pressedCard]}
                    >
                      <AppCard accentColor={getSubjectCardAccent(resource.subjectName)} style={styles.recentCard}>
                        <View style={styles.resourceHeader}>
                          <View style={styles.resourceTitleBlock}>
                            <Text numberOfLines={1} style={typography.subjectName}>
                              {resource.title}
                            </Text>
                            <Text style={typography.body}>
                              {resource.chapterName} - {resource.fileType}
                            </Text>
                          </View>
                          <MaterialCommunityIcons name="open-in-new" size={18} color={premiumColors.indigo} />
                        </View>
                      </AppCard>
                    </Pressable>
                  ))}
                </View>
              </AppCard>
            ) : null}

            {spaceNotice ? (
              <AppCard style={styles.noticeCard}>
                <Text style={styles.noticeText}>{spaceNotice}</Text>
              </AppCard>
            ) : null}

            {groupedResources.length === 0 ? (
              <AppCard>
                <MaterialCommunityIcons name="folder-open-outline" size={36} color={premiumColors.indigo} />
                <Text style={typography.sectionHeader}>No files found</Text>
                <Text style={typography.body}>
                  {normalizedSearch
                    ? "Try a different search term or switch folders."
                    : "Add files from a subject workspace to build your chapter library."}
                </Text>
                <AppButton
                  label="Open Subject Workspace"
                  onPress={() => {
                    const firstSubject = subjectsOverview[0];
                    if (firstSubject) {
                      router.push({
                        pathname: "/subject/[subjectId]",
                        params: { subjectId: firstSubject.id },
                      });
                    }
                  }}
                />
              </AppCard>
            ) : null}
          </View>
        }
        renderItem={({ item: [groupLabel, groupResources] }) => (
          <View style={styles.groupBlock}>
            <Text style={typography.sectionHeader}>{groupLabel}</Text>
            <View style={styles.resourceList}>
              {groupResources.map((resource) => {
                const accentColor = getSubjectCardAccent(resource.subjectName);
                const isImage = isImageResource(resource);
                const isAudio = isAudioResource(resource);
                const isVideo = isVideoResource(resource);
                const actionLabel = isImage
                  ? "Open Gallery"
                  : isAudio
                    ? "Play Audio"
                    : isVideo
                      ? "Play Video"
                      : "Open Resource";
                const iconName = isImage
                  ? "image-multiple"
                  : isAudio
                    ? "music-note"
                    : isVideo
                      ? "movie-open-outline"
                      : isPdfResource(resource)
                        ? "file-pdf-box"
                        : resource.fileType === "link"
                          ? "link-variant"
                          : "file-document-outline";

                return (
                  <AppCard key={resource.id} accentColor={accentColor}>
                    <View style={styles.resourceHeader}>
                      <View style={styles.resourceTitleBlock}>
                        <Text numberOfLines={2} style={typography.subjectName}>
                          {resource.title}
                        </Text>
                        <Text style={typography.body}>
                          {resource.subjectName} - {resource.chapterName}
                        </Text>
                      </View>
                      <Pressable onPress={() => void handleOpenResource(resource)} style={styles.openButton}>
                        <MaterialCommunityIcons name="open-in-new" size={18} color={premiumColors.indigo} />
                      </Pressable>
                    </View>

                    {resource.notes ? <Text style={typography.body}>{resource.notes}</Text> : null}

                    <View style={styles.resourceMetaRow}>
                      <View style={[styles.resourceTypePill, { backgroundColor: accentColor }]}>
                        <MaterialCommunityIcons name={iconName} size={14} color="#FFFFFF" />
                        <Text style={styles.resourceTypeText}>{resource.fileType.toUpperCase()}</Text>
                      </View>
                      {resource.fileSize != null ? (
                        <Text style={typography.caption}>{formatFileSize(resource.fileSize)}</Text>
                      ) : null}
                      {isImage && resource.images.length > 1 ? (
                        <Text style={typography.caption}>{resource.images.length} images</Text>
                      ) : null}
                    </View>

                    <Text numberOfLines={1} style={[typography.caption, styles.filePath]}>
                      {resource.fileUrl}
                    </Text>

                    <AppButton
                      label={actionLabel}
                      variant="secondary"
                      onPress={() => void handleOpenResource(resource)}
                    />
                  </AppCard>
                );
              })}
            </View>
          </View>
        )}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
  },
  page: {
    gap: spacing.lg,
  },
  listContent: {
    paddingTop: spacing.lg,
    paddingBottom: 100,
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filterRow: {
    gap: spacing.sm,
  },
  subjectFilterList: {
    gap: spacing.sm,
  },
  filterColumns: {
    gap: spacing.sm,
  },
  filterChip: {
    flex: 1,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  folderGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  folderCardWrapper: {
    width: "48%",
  },
  folderCard: {
    minHeight: 132,
    alignItems: "flex-start",
    justifyContent: "space-between",
    backgroundColor: premiumColors.surfaceMuted,
  },
  folderCardActive: {
    borderColor: premiumColors.indigo,
    backgroundColor: "rgba(74, 108, 247, 0.14)",
  },
  folderTitle: {
    color: premiumColors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  recentList: {
    gap: spacing.sm,
  },
  recentCard: {
    backgroundColor: premiumColors.surfaceMuted,
  },
  groupBlock: {
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  resourceList: {
    gap: spacing.md,
  },
  resourceHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  resourceTitleBlock: {
    flex: 1,
    gap: spacing.xs,
  },
  resourceMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  resourceTypePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  resourceTypeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  filePath: {
    flex: 1,
  },
  openButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: premiumColors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  pressedCard: {
    opacity: 0.96,
    transform: [{ translateY: 1 }],
  },
  noticeCard: {
    borderColor: premiumColors.danger,
  },
  noticeText: {
    color: premiumColors.danger,
    fontSize: 14,
    fontWeight: "700",
  },
});

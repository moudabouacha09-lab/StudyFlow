import NetInfo from "@react-native-community/netinfo";
import React, { useMemo, useState } from "react";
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
import { AppButton, AppCard, AppSectionHeader, ChoiceChip, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";

const formatGroupLabel = (value: Date) =>
  value.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const normalizeFileUri = (fileUrl: string) => {
  if (/^(file|content):\/\//i.test(fileUrl)) {
    return fileUrl;
  }

  if (fileUrl.startsWith("/")) {
    return `file://${fileUrl}`;
  }

  return fileUrl;
};

export default function StudySpaceScreen() {
  const router = useRouter();
  const { isReady, subjectsOverview, resourceLibrary } = useStudyData();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [spaceNotice, setSpaceNotice] = useState<string | null>(null);

  const filteredResources = useMemo(
    () =>
      resourceLibrary.filter((resource) =>
        selectedSubjectId ? resource.subjectId === selectedSubjectId : true,
      ),
    [resourceLibrary, selectedSubjectId],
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

  const handleOpenResource = async (resource: (typeof filteredResources)[number]) => {
    try {
      setSpaceNotice(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const looksLikeImage =
        resource.fileType === "image" || /\.(png|jpe?g|gif|webp|bmp)$/i.test(resource.fileUrl);
      const looksLikePdf = resource.fileType === "pdf" || /\.pdf$/i.test(resource.fileUrl);

      if (/^https?:\/\//i.test(resource.fileUrl)) {
        const networkState = await NetInfo.fetch();
        if (!networkState.isConnected || networkState.isInternetReachable === false) {
          setSpaceNotice("Network error");
          return;
        }

        await Linking.openURL(resource.fileUrl);
        return;
      }

      if (looksLikeImage && resource.fileUrl.startsWith("file://")) {
        router.push({
          pathname: "/resource-viewer" as never,
          params: {
            uri: resource.fileUrl,
            title: resource.title,
          } as never,
        });
        return;
      }

      const fileUri = normalizeFileUri(resource.fileUrl);

      if (Platform.OS === "android") {
        const contentUri = fileUri.startsWith("content://")
          ? fileUri
          : await FileSystem.getContentUriAsync(fileUri);

        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          flags: 1,
          type: looksLikePdf ? "application/pdf" : undefined,
        });
        return;
      }

      await Linking.openURL(fileUri);
    } catch (error) {
      if (resource.fileType === "pdf" || /\.pdf$/i.test(resource.fileUrl)) {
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
              subtitle="Browse your library by subject and date. Local images open in-app, while PDFs and documents open with your phone's own apps."
            />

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

            {spaceNotice ? (
              <AppCard style={styles.noticeCard}>
                <Text style={styles.noticeText}>{spaceNotice}</Text>
              </AppCard>
            ) : null}

            {groupedResources.length === 0 ? (
              <AppCard>
                <MaterialCommunityIcons name="folder-open-outline" size={36} color={premiumColors.indigo} />
                <Text style={typography.sectionHeader}>No resources yet</Text>
                <Text style={typography.body}>
                  Add PDFs, pictures, or links from a subject workspace to build your personal study library.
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

            <FlatList
              data={groupResources}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              contentContainerStyle={styles.resourceList}
              renderItem={({ item: resource }) => {
                const accentColor = getSubjectCardAccent(resource.subjectName);

                return (
                  <AppCard accentColor={accentColor}>
                    <View style={styles.resourceHeader}>
                      <View style={styles.resourceTitleBlock}>
                        <Text numberOfLines={2} style={typography.subjectName}>
                          {resource.title}
                        </Text>
                        <Text style={typography.body}>
                          {resource.subjectName} - {resource.fileType}
                        </Text>
                      </View>
                      <Pressable onPress={() => void handleOpenResource(resource)} style={styles.openButton}>
                        <MaterialCommunityIcons name="open-in-new" size={18} color={premiumColors.indigo} />
                      </Pressable>
                    </View>

                    {resource.notes ? <Text style={typography.body}>{resource.notes}</Text> : null}

                    <View style={styles.resourceMetaRow}>
                      <View style={[styles.resourceTypePill, { backgroundColor: accentColor }]}>
                        <Text style={styles.resourceTypeText}>{resource.fileType.toUpperCase()}</Text>
                      </View>
                      <Text numberOfLines={1} style={[typography.caption, styles.filePath]}>
                        {resource.fileUrl}
                      </Text>
                    </View>

                    <AppButton
                      label={resource.fileType === "image" ? "Open Preview" : "Open Resource"}
                      variant="secondary"
                      onPress={() => void handleOpenResource(resource)}
                    />
                  </AppCard>
                );
              }}
            />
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
    alignItems: "center",
    gap: spacing.sm,
  },
  resourceTypePill: {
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
  noticeCard: {
    borderColor: premiumColors.danger,
  },
  noticeText: {
    color: premiumColors.danger,
    fontSize: 14,
    fontWeight: "700",
  },
});

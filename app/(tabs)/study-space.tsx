import NetInfo from "@react-native-community/netinfo";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useStudyData } from "@/app/context/study-data-context";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";

const formatGroupLabel = (value: Date) =>
  value.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

export default function StudySpaceScreen() {
  const colors = useColors();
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

  const handleOpenResource = async (resourceUrl: string) => {
    try {
      setSpaceNotice(null);

      if (/^https?:\/\//i.test(resourceUrl)) {
        const networkState = await NetInfo.fetch();
        if (!networkState.isConnected || networkState.isInternetReachable === false) {
          setSpaceNotice("Network error");
          return;
        }
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await Linking.openURL(resourceUrl);
    } catch {
      setSpaceNotice("Could not open this resource.");
    }
  };

  if (!isReady) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6 pb-6">
          <View className="gap-2">
            <Text className="text-3xl font-bold text-foreground">Study Space</Text>
            <Text className="text-base text-muted">
              Browse your subject resources as a dated library. Local files open offline, while web links need a network connection.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-sm font-semibold text-muted">Filter by subject</Text>
            <View className="flex-row flex-wrap gap-2">
              <Pressable
                onPress={() => setSelectedSubjectId(null)}
                style={({ pressed }) => ({
                  backgroundColor: selectedSubjectId === null ? colors.primary : colors.background,
                  borderColor: selectedSubjectId === null ? colors.primary : colors.border,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="rounded-full border px-4 py-2"
              >
                <Text className={selectedSubjectId === null ? "text-background font-semibold" : "text-foreground"}>
                  All subjects
                </Text>
              </Pressable>

              {subjectsOverview.map((subject) => {
                const isActive = selectedSubjectId === subject.id;

                return (
                  <Pressable
                    key={subject.id}
                    onPress={() => setSelectedSubjectId(subject.id)}
                    style={({ pressed }) => ({
                      backgroundColor: isActive ? colors.primary : colors.background,
                      borderColor: isActive ? colors.primary : colors.border,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="rounded-full border px-4 py-2"
                  >
                    <Text className={isActive ? "text-background font-semibold" : "text-foreground"}>
                      {subject.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {spaceNotice ? (
            <View
              className="rounded-3xl border p-4"
              style={{ backgroundColor: colors.surface, borderColor: colors.error }}
            >
              <Text className="text-sm text-error">{spaceNotice}</Text>
            </View>
          ) : null}

          {groupedResources.length === 0 ? (
            <View
              className="rounded-3xl border p-6 gap-4"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-lg font-semibold text-foreground">No resources yet</Text>
              <Text className="text-sm text-muted">
                Add PDFs, image links, notes, or file paths from a subject workspace to build your study library.
              </Text>
              <Pressable
                onPress={() => {
                  const firstSubject = subjectsOverview[0];
                  if (firstSubject) {
                    router.push({
                      pathname: "/subject/[subjectId]",
                      params: { subjectId: firstSubject.id },
                    });
                  }
                }}
                style={({ pressed }) => ({
                  backgroundColor: colors.primary,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="rounded-2xl p-4 items-center"
              >
                <Text className="font-semibold text-background">Open a subject workspace</Text>
              </Pressable>
            </View>
          ) : (
            groupedResources.map(([groupLabel, groupResources]) => (
              <View key={groupLabel} className="gap-3">
                <Text className="text-lg font-semibold text-foreground">{groupLabel}</Text>

                {groupResources.map((resource) => (
                  <View
                    key={resource.id}
                    className="rounded-3xl border p-5 gap-3"
                    style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                  >
                    <View className="flex-row items-start justify-between gap-3">
                      <View className="flex-1 gap-1">
                        <Text className="text-lg font-semibold text-foreground">{resource.title}</Text>
                        <Text className="text-sm text-muted">
                          {resource.subjectName} - {resource.fileType}
                        </Text>
                      </View>
                      <Pressable onPress={() => void handleOpenResource(resource.fileUrl)}>
                        <Text className="text-sm font-semibold text-primary">Open</Text>
                      </Pressable>
                    </View>

                    {resource.notes ? <Text className="text-sm text-muted">{resource.notes}</Text> : null}
                    <Text className="text-xs text-muted">{resource.fileUrl}</Text>
                  </View>
                ))}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

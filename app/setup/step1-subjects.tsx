import React, { useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { ScreenContainer } from "@/components/screen-container";
import { useSetup } from "@/app/context/setup-context";
import { useColors } from "@/hooks/use-colors";

export default function Step1Subjects() {
  const colors = useColors();
  const { setup, addSubject, removeSubject, goToStep, setCurrentSubjectIndex } = useSetup();
  const [subjectName, setSubjectName] = useState("");
  const [subjectCoefficient, setSubjectCoefficient] = useState("1");

  const handleAddSubject = () => {
    const name = subjectName.trim();
    if (!name) {
      return;
    }

    addSubject({
      name,
      educationSystem: null,
      gradeLevel: null,
      coefficient: Math.max(1, Number(subjectCoefficient) || 1),
      curriculumSource: "custom",
      templateId: null,
      curriculum: "",
      notes: "",
      examDate: "",
    });

    setSubjectName("");
    setSubjectCoefficient("1");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6">
          <View className="gap-2">
            <Text className="text-3xl font-bold text-foreground">Build Your Study Workspace</Text>
            <Text className="text-base text-muted">
              Add your subjects one by one. Each subject gets its own coefficient, chapters, and lessons.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-5"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">Add a subject</Text>
              <Text className="text-sm text-muted">
                Example: History, Mathematics, Science, Philosophy.
              </Text>
            </View>

            <TextInput
              placeholder="Subject name"
              value={subjectName}
              onChangeText={setSubjectName}
              placeholderTextColor={colors.muted}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <TextInput
              placeholder="Coefficient"
              value={subjectCoefficient}
              onChangeText={setSubjectCoefficient}
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <View
              className="rounded-2xl p-4"
              style={{ backgroundColor: colors.background }}
            >
              <Text className="text-sm font-semibold text-foreground">Offline logic mode</Text>
              <Text className="mt-1 text-sm text-muted">
                No AI is used here. Your progress bars and coach suggestions will follow the chapters and lessons you type yourself.
              </Text>
            </View>

            <Pressable
              onPress={handleAddSubject}
              style={({ pressed }) => ({
                backgroundColor: subjectName.trim() ? colors.primary : colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background">Add Subject</Text>
            </Pressable>
          </View>

          <View className="gap-3">
            <Text className="text-sm font-semibold text-muted">
              Selected subjects ({setup.subjects.length})
            </Text>

            {setup.subjects.length === 0 ? (
              <View
                className="rounded-3xl border p-6"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <Text className="text-base font-semibold text-foreground">No subjects yet</Text>
                <Text className="mt-1 text-sm text-muted">
                  Add at least one subject to continue to the chapter and lesson setup.
                </Text>
              </View>
            ) : (
              <FlatList
                data={setup.subjects}
                keyExtractor={(item) => item.id}
                scrollEnabled={false}
                renderItem={({ item }) => (
                  <View
                    className="mb-3 rounded-2xl border p-4"
                    style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                  >
                    <View className="flex-row items-start justify-between gap-3">
                      <View className="flex-1 gap-1">
                        <Text className="text-lg font-semibold text-foreground">{item.name}</Text>
                        <Text className="text-xs text-muted">
                          Chapters and lessons will be added on the next screen.
                        </Text>
                      </View>

                      <View className="items-end gap-3">
                        <View
                          className="rounded-full px-3 py-1"
                          style={{ backgroundColor: colors.primary }}
                        >
                          <Text className="font-semibold text-background">Coef {item.coefficient}</Text>
                        </View>

                        <Pressable onPress={() => removeSubject(item.id)}>
                          <Text className="text-sm font-semibold text-error">Remove</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                )}
              />
            )}
          </View>

          <View className="pt-2">
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                setCurrentSubjectIndex(0);
                goToStep(2);
                router.push("/setup/step2-curriculum");
              }}
              disabled={setup.subjects.length === 0}
              style={({ pressed }) => ({
                backgroundColor: setup.subjects.length > 0 ? colors.primary : colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background text-base">Continue to Curriculum</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

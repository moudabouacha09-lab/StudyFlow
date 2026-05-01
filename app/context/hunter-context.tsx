import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { usePlanning } from "@/app/context/planning-context";

import {
  HUNTER_PROFILE_STORAGE_KEY,
  BOSS_ROTATION,
  V4_COLORS,
  SYSTEM_FONT,
  addHunterXP,
  calculateAwardedXP,
  deductHunterXP,
  evaluateHunterAchievements,
  getRankState,
  toHunterDateKey,
  sanitizeHunterProfile,
  createDefaultHunterProfile,
  type HunterMission,
  type HunterProfile,
  type RankState,
} from "@/lib/hunter-system";

/** 🔒 V4 VALIDATION RULES */
const validateV4Missions = (missions: HunterMission[]) => {
  if (missions.length < 5) return { valid: false, error: "يجب أن يكون لديك 5 مهام على الأقل" };
  const mainSubjects = ['Maths', 'Physics', 'Science'];
  const mainCount = missions.filter(m => mainSubjects.includes(m.subject)).length;
  if (mainCount < 2) return { valid: false, error: "يجب بقاء مهمتين من (رياضيات/فيزياء/علوم)" };
  return { valid: true };
};

type HunterContextType = {
  isReady: boolean;
  profile: HunterProfile;
  summary: {
    rankState: RankState;
    dailyXPCap: number;
    dailyXPRemaining: number;
    achievementsEarned: number;
    achievementTotal: number;
  };
  completeDailyMission: (missionId: string) => Promise<void>;
  updateDailyMission: (missionId: string, updates: Partial<HunterMission>) => Promise<{success: boolean, error?: string}>;
  addDailyMission: (newMission: HunterMission) => Promise<{success: boolean, error?: string}>;
  deleteDailyMission: (missionId: string) => Promise<{success: boolean, error?: string}>;
  defeatBoss: () => Promise<void>;
  startBossBattle: () => Promise<void>;
  resetTodayDailyMissions: () => Promise<void>;
};

const HunterContext = createContext<HunterContextType | undefined>(undefined);

export function HunterProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<HunterProfile>(createDefaultHunterProfile());
  const [isReady, setIsReady] = useState(false);
  const [penaltyActive, setPenaltyActive] = useState(false);
  
  const summary = useMemo(() => {
    const rs = getRankState(profile.totalXP);
    return {
      rankState: rs,
      dailyXPCap: 500,
      dailyXPRemaining: Math.max(0, 500 - profile.dailyXPEarned),
      achievementsEarned: profile.achievements.length,
      achievementTotal: 10,
    };
  }, [profile]);

  const syncV4System = useCallback(async (data: HunterProfile) => {
    const now = new Date();
    const todayKey = toHunterDateKey(now);
    let updated = { ...data };
    let penaltyTriggered = false;

    if (updated.dailyXPResetDate && updated.dailyXPResetDate !== todayKey) {
      const allDone = updated.dailyMissions.every(m => m.completedAt);
      if (!allDone && updated.dailyMissions.length > 0) {
        updated = deductHunterXP(updated, 200);
        updated.stats.totalPenalties += 1;
        penaltyTriggered = true;
      }
      updated.dailyXPResetDate = todayKey;
      updated.dailyXPEarned = 0;
      updated.dailyMissions = updated.dailyMissions.map(m => ({ ...m, completedAt: null, xpAwarded: false }));
    }

    const lastBoss = updated.lastBossDate ? new Date(updated.lastBossDate) : null;
    const daysSinceBoss = lastBoss ? (now.getTime() - lastBoss.getTime()) / (1000 * 3600 * 24) : 99;
    if (daysSinceBoss >= 3) {
      if (!updated.currentBossDefeated && updated.lastBossDate) updated = deductHunterXP(updated, 150);
      updated.lastBossDate = now.toISOString();
      updated.currentBossDefeated = false;
      updated.bossRotationIndex = (updated.bossRotationIndex + 1) % 4;
    }

    if (penaltyTriggered) setPenaltyActive(true);
    return updated;
  }, []);

  const saveProfile = async (newProfile: HunterProfile) => {
    const finalized = evaluateHunterAchievements(newProfile);
    setProfile(finalized);
    await AsyncStorage.setItem(HUNTER_PROFILE_STORAGE_KEY, JSON.stringify(finalized));
  };

  useEffect(() => {
    const load = async () => {
      const raw = await AsyncStorage.getItem(HUNTER_PROFILE_STORAGE_KEY);
      if (raw) {
        const synced = await syncV4System(sanitizeHunterProfile(JSON.parse(raw)));
        setProfile(synced);
      }
      setIsReady(true);
    };
    load();
  }, [syncV4System]);

  const completeDailyMission = async (missionId: string) => {
    const mission = profile.dailyMissions.find(m => m.id === missionId);
    if (!mission || mission.completedAt) return;
    const awardedXP = calculateAwardedXP(profile, mission.xp, "daily");
    let next = addHunterXP(profile, awardedXP);
    next.dailyMissions = next.dailyMissions.map(m => m.id === missionId ? { ...m, completedAt: new Date().toISOString(), xpAwarded: true } : m);
    next.dailyXPEarned += awardedXP;
    next.stats.dailyMissionsCompleted += 1;
    await saveProfile(next);
  };

  const deleteDailyMission = async (missionId: string) => {
    const filtered = profile.dailyMissions.filter(m => m.id !== missionId);
    const validation = validateV4Missions(filtered);
    if (!validation.valid) return { success: false, error: validation.error };
    await saveProfile({ ...profile, dailyMissions: filtered });
    return { success: true };
  };

  const addDailyMission = async (newMission: HunterMission) => {
    const nextList = [...profile.dailyMissions, newMission];
    const validation = validateV4Missions(nextList);
    if (!validation.valid) return { success: false, error: validation.error };
    await saveProfile({ ...profile, dailyMissions: nextList });
    return { success: true };
  };

  const updateDailyMission = async (missionId: string, updates: Partial<HunterMission>) => {
    const nextList = profile.dailyMissions.map(m => m.id === missionId ? { ...m, ...updates } : m);
    const validation = validateV4Missions(nextList);
    if (!validation.valid) return { success: false, error: validation.error };
    await saveProfile({ ...profile, dailyMissions: nextList });
    return { success: true };
  };

  const defeatBoss = async () => {
    const boss = BOSS_ROTATION[profile.bossRotationIndex];
    const awardedXP = calculateAwardedXP(profile, boss.rewardXP, "boss");
    let next = addHunterXP(profile, awardedXP);
    next.currentBossDefeated = true;
    next.stats.totalBossesDefeated += 1;
    next.bossTrophies.push({ id: `tr-${Date.now()}`, bossName: boss.name, defeatedAt: new Date().toISOString(), weekKey: toHunterDateKey(new Date()) });
    await saveProfile(next);
  };

  const startBossBattle = async () => {};
  const resetTodayDailyMissions = async () => {
    const next = { ...profile, dailyMissions: profile.dailyMissions.map(m => ({ ...m, completedAt: null, xpAwarded: false })), totalXP: Math.max(0, profile.totalXP - profile.dailyXPEarned), dailyXPEarned: 0 };
    await saveProfile(next);
  };

  return (
    <HunterContext.Provider value={{ isReady, profile, summary, completeDailyMission, deleteDailyMission, addDailyMission, updateDailyMission, defeatBoss, startBossBattle, resetTodayDailyMissions }}>
      {children}
      {penaltyActive && <PenaltyOverlay onDone={() => setPenaltyActive(false)} />}
    </HunterContext.Provider>
  );
}

function PenaltyOverlay({ onDone }: { onDone: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.sequence([Animated.delay(500), Animated.loop(Animated.sequence([Animated.timing(shake, { toValue: 10, duration: 50, useNativeDriver: true }), Animated.timing(shake, { toValue: -10, duration: 50, useNativeDriver: true }), Animated.timing(shake, { toValue: 0, duration: 50, useNativeDriver: true })]), { iterations: 5 })])
    ]).start();
  }, []);
  return (
    <Animated.View style={[styles.penaltyScreen, { opacity, transform: [{ translateX: shake }] }]}>
      <Text style={styles.penaltyAlert}>⚠️ SYSTEM ALERT</Text>
      <Text style={styles.penaltyText}>النظام غير راضٍ عنك أيها الصياد</Text>
      <Text style={[styles.penaltyAlert, { marginTop: 40, fontSize: 18 }]}>PENALTY: -200 XP | STREAK: 0</Text>
      <Text style={styles.dismissHint} onPress={onDone}>[ TAP TO CONTINUE... ]</Text>
    </Animated.View>
  );
}

export const useHunter = () => {
  const context = useContext(HunterContext);
  if (!context) throw new Error("useHunter must be used within HunterProvider");
  return context;
};

const styles = StyleSheet.create({
  penaltyScreen: { ...StyleSheet.absoluteFillObject, backgroundColor: V4_COLORS.darkRed, justifyContent: 'center', alignItems: 'center', zIndex: 9999, padding: 20 },
  penaltyAlert: { fontFamily: SYSTEM_FONT, color: V4_COLORS.alertRed, fontSize: 28, fontWeight: '900', textAlign: 'center', letterSpacing: 2, textTransform: 'uppercase' },
  penaltyText: { fontFamily: SYSTEM_FONT, color: '#fff', fontSize: 16, textAlign: 'center', marginTop: 15, lineHeight: 24 },
  dismissHint: { fontFamily: SYSTEM_FONT, color: V4_COLORS.systemCyan, marginTop: 60, fontSize: 14, fontWeight: 'bold' }
});
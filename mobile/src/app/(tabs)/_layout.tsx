import { Ionicons } from "@expo/vector-icons";
import { Redirect, router, Tabs } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "@/auth/AuthContext";
import { colors } from "@/components/ui";

type IconName = keyof typeof Ionicons.glyphMap;

/** Icon tab: viền khi không chọn, đặc khi đang chọn (giống thanh điều hướng web). */
const tabIcon =
  (outline: IconName, filled: IconName) =>
  ({ focused, size }: { focused: boolean; size: number }) => (
    <Ionicons name={focused ? filled : outline} size={size} color={focused ? colors.brand : colors.muted} />
  );

/** Tab: Tổng quan, Ăn uống, Tập luyện, Chat (đồng bộ thương hiệu & thứ tự với web AppHeader). */
export default function TabsLayout() {
  const { state, signOut } = useAuth();
  if (state.status === "signedIn" && state.freshSignup) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerTitleAlign: "center",
        headerStyle: {
          backgroundColor: colors.white,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        } as object,
        headerTitleStyle: {
          color: colors.text,
          fontWeight: "700",
          fontSize: 16,
        },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          paddingTop: 4,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
        headerLeft: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 14 }}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 9,
                backgroundColor: colors.brand,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 14 }}>F</Text>
            </View>
            <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>FitAI</Text>
          </View>
        ),
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            onPress={() => void signOut()}
            hitSlop={8}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                marginRight: 14,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: colors.surfaceMuted,
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="log-out-outline" size={14} color={colors.text} />
            <Text style={{ color: colors.text, fontWeight: "600", fontSize: 12 }}>Đăng xuất</Text>
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Tổng quan", tabBarIcon: tabIcon("grid-outline", "grid") }} />
      <Tabs.Screen name="meals" options={{ title: "Ăn uống", tabBarIcon: tabIcon("restaurant-outline", "restaurant") }} />
      <Tabs.Screen
        name="log-action"
        options={{
          title: "",
          tabBarLabel: () => null,
          tabBarButton: ({ accessibilityState, style }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chụp hoặc tải ảnh đồ ăn"
              accessibilityState={accessibilityState}
              onPress={() => router.push("/scan-meal")}
              style={({ pressed }) => [
                style,
                {
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 29,
                  marginTop: -22,
                  backgroundColor: colors.brand,
                  borderWidth: 3.5,
                  borderColor: colors.white,
                  alignItems: "center",
                  justifyContent: "center",
                  shadowColor: "#143326",
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.25,
                  shadowRadius: 8,
                  elevation: 6,
                }}
              >
                <Ionicons name="restaurant" size={22} color="#ffffff" />
                <View
                  style={{
                    position: "absolute",
                    top: -2,
                    right: -2,
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    backgroundColor: colors.brandMid,
                    borderWidth: 2,
                    borderColor: colors.white,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="add" size={14} color="#ffffff" />
                </View>
              </View>
            </Pressable>
          ),
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            router.push("/scan-meal");
          },
        }}
      />
      <Tabs.Screen name="training" options={{ title: "Tập luyện", tabBarIcon: tabIcon("barbell-outline", "barbell") }} />
      <Tabs.Screen
        name="chat"
        options={{ title: "Chat", tabBarIcon: tabIcon("chatbubbles-outline", "chatbubbles"), tabBarHideOnKeyboard: true }}
      />
    </Tabs>
  );
}

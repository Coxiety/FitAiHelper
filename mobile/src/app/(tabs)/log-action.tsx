import { Redirect } from "expo-router";

/** Route giữ chỗ cho nút Camera ở giữa thanh tab; không bao giờ để hiện màn hình trắng. */
export default function LogActionPlaceholder() {
  return <Redirect href="/(tabs)" />;
}

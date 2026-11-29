import { Image, Text, View } from "react-native";
import alineoMark from "../assets/brand/alineo-mark-1024.png";
import wordmarkDark from "../assets/brand/alineo-wordmark-dark.png";
import wordmarkLight from "../assets/brand/alineo-wordmark-light.png";
import { colors, useAppearance } from "./design-tokens";

/** Selected Alineo mark and wordmark, shared by the welcome screen and navigation. */
export function BrandLogo({
  size = 44,
  showTagline = false,
  centered = false,
}: {
  size?: number;
  showTagline?: boolean;
  centered?: boolean;
}) {
  const { appearance } = useAppearance();
  const wordmarkHeight = size * (showTagline ? 0.38 : 0.32);
  const wordmarkWidth = wordmarkHeight * (777 / 124);
  const wordmark = appearance.scheme === "dark" ? wordmarkLight : wordmarkDark;
  const showWordmark = size > 32 || showTagline;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={showTagline ? "Alineo. Tout votre quotidien, mieux aligné." : "Alineo"}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: centered ? "center" : "flex-start",
        gap: Math.max(8, size * 0.18),
      }}
    >
      <Image
        accessible={false}
        source={alineoMark}
        resizeMode="contain"
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.25,
          backgroundColor: "#F7F8F5",
        }}
      />
      {showWordmark && (
        <View importantForAccessibility="no-hide-descendants" style={{ gap: showTagline ? 4 : 0 }}>
          <Image
            accessible={false}
            source={wordmark}
            resizeMode="contain"
            style={{ width: wordmarkWidth, height: wordmarkHeight }}
          />
          {showTagline && (
            <Text
              style={{
                color: colors.muted,
                fontSize: Math.max(11, size * 0.16),
                lineHeight: Math.max(15, size * 0.22),
                letterSpacing: 0.1,
              }}
            >
              Tout votre quotidien, mieux aligné.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

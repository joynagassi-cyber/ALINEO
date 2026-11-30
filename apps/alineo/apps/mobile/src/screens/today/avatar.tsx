import { Text, View } from "react-native";
import { colors } from "../../design-tokens";

export function Avatar({ name, index = 0 }: { name: string; index?: number }) {
  return (
    <View
      accessible={false}
      style={{
        width: 35,
        height: 35,
        borderRadius: 12,
        backgroundColor: [colors.orange, colors.lavender, colors.green, colors.sky][index % 4],
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Text style={{ color: colors.text, fontSize: 12, fontWeight: "500" }}>
        {name
          .split(" ")
          .map((part) => part[0])
          .slice(0, 2)
          .join("")}
      </Text>
    </View>
  );
}

import { ChevronRight } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import type { CalendarEvent } from "../../../../../packages/domain/src";
import { colors, layoutTokens } from "../../design-tokens";
import { s, timeLabel } from "../../ui";
import { useWorkspace } from "../../workspace";

export function AgendaRow({
  event,
  index = 0,
  neighbors,
}: {
  event: CalendarEvent;
  index?: number;
  neighbors?: CalendarEvent[];
}) {
  const { open } = useWorkspace();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir l’événement : ${event.title}, ${event.allDay ? "toute la journée" : timeLabel(event.start, event.timeZone)}${event.location ? `, ${event.location}` : ""}`}
      onPress={() => open({ type: "event", event, neighbors })}
      style={[s.row, { gap: 16, paddingVertical: 14, minHeight: layoutTokens.minTouchTarget + 16 }]}
    >
      <View style={{ width: 65 }}>
        <Text style={s.text}>
          {event.allDay ? "Toute la journée" : timeLabel(event.start, event.timeZone)}
        </Text>
        {!event.allDay && <Text style={s.small}>{timeLabel(event.end, event.timeZone)}</Text>}
      </View>
      <View
        accessible={false}
        style={{
          width: 3,
          height: 42,
          borderRadius: 4,
          backgroundColor: [colors.accent, colors.green, colors.lavender][index % 3],
        }}
      />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[s.text, { fontSize: 13, fontWeight: "500" }]}>{event.title}</Text>
        <Text numberOfLines={1} style={s.small}>
          {event.location ||
            (event.attendees.length
              ? `${event.attendees.length} participant${event.attendees.length > 1 ? "s" : ""}`
              : "Un moment pour vous")}
        </Text>
      </View>
      <ChevronRight size={14} color={colors.muted} />
    </Pressable>
  );
}

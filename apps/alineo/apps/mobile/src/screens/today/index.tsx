import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Inbox,
  Mail,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { useAgentWorkspace } from "../../agent-workspace";
import { colors, layoutTokens } from "../../design-tokens";
import { useLayout } from "../../layout";
import {
  Button,
  Card,
  Empty,
  LinkRow,
  Mascot,
  relativeDate,
  SectionHeading,
  s,
  timeLabel,
} from "../../ui";
import { useWorkspace } from "../../workspace";
import { AgendaRow } from "./agenda-row";
import { Avatar } from "./avatar";
import { selectTodayEvents, selectUnreadMail, todayDate } from "./model";

export { AgendaRow } from "./agenda-row";
export { selectTodayEvents, selectUnreadMail } from "./model";

export function TodayScreen() {
  const { workspace, navigate, open, ask } = useWorkspace();
  const { data: agent } = useAgentWorkspace();
  const layout = useLayout();
  const desktop = layout.hasContextPanel;
  const wide = layout.isWide;
  const heroWide = layout.isWide && layout.width >= 1680;
  const compactPhone = layout.isPhone && layout.width < 360;
  const events = selectTodayEvents(workspace.events, todayDate());
  const unread = selectUnreadMail(workspace.mail);
  const pending = workspace.actions.filter((action) => action.status === "awaiting_review");
  const sideBySide = desktop && layout.width >= 1280;
  const cardWidth = layout.isPhone ? "100%" : wide ? "30%" : "47%";
  const summary = `${events.length ? `${events.length} événement${events.length > 1 ? "s" : ""} dans votre calendrier` : "Votre calendrier est dégagé"}${unread.length ? `, ${unread.length} courriel${unread.length > 1 ? "s" : ""} non lu${unread.length > 1 ? "s" : ""}` : ""}.\nFaisons de la place à l’essentiel.`;

  return (
    <View style={{ gap: layout.isPhone ? 25 : 22 }}>
      <TodayHero
        desktop={desktop}
        sideBySide={sideBySide}
        compactPhone={compactPhone}
        wide={heroWide}
        summary={summary}
        eventCount={events.length}
        mailCount={unread.length}
        avatar={agent?.identity.avatar}
        appearance={agent?.identity.micOrb}
        onOrganize={() => ask("Aide-moi à organiser ma journée")}
      />

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 13,
          alignItems: "stretch",
        }}
      >
        <SummaryCard
          label="COURRIELS NON LUS"
          value={unread.length}
          note="Un œil sur votre boîte de réception"
          icon={Mail}
          tint={colors.sky}
          width={cardWidth}
          phone={layout.isPhone}
          onPress={() => navigate("mail")}
        />
        <SummaryCard
          label="AUJOURD’HUI"
          value={events.length}
          note="Faites de la place à vos priorités"
          icon={CalendarDays}
          tint={colors.green}
          width={cardWidth}
          phone={layout.isPhone}
          onPress={() => navigate("calendar")}
        />
        <SummaryCard
          label="À VALIDER"
          value={pending.length}
          note="Votre validation fait avancer les choses"
          icon={ShieldCheck}
          tint={colors.lavender}
          width={cardWidth}
          phone={layout.isPhone}
          onPress={() => navigate("activity")}
        />
      </View>

      <View
        style={{
          flexDirection: layout.isPhone ? "column" : "row",
          flexWrap: "wrap",
          gap: layout.isPhone ? 22 : 16,
        }}
      >
        <View style={{ flexGrow: 1, flexBasis: cardWidth, minWidth: layout.isPhone ? 0 : 260 }}>
          <AgendaCard
            events={events}
            onCreate={() => open({ type: "event" })}
            onAll={() => navigate("calendar")}
          />
        </View>
        <View style={{ flexGrow: 1, flexBasis: cardWidth, minWidth: layout.isPhone ? 0 : 260 }}>
          <MailCard
            messages={workspace.mail}
            openMessage={(mail) => open({ type: "mail", mail })}
            onAll={() => navigate("mail")}
          />
        </View>
        <View style={{ flexGrow: 1, flexBasis: cardWidth, minWidth: layout.isPhone ? 0 : 260 }}>
          <SuggestionsCard onAsk={ask} />
        </View>
        <View style={{ flexGrow: 1, flexBasis: cardWidth, minWidth: layout.isPhone ? 0 : 260 }}>
          <ApprovalsCard
            pending={pending}
            activity={workspace.activity}
            openReview={(action) => open({ type: "review", action })}
            onAll={() => navigate("activity")}
          />
        </View>
      </View>
    </View>
  );
}

function TodayHero({
  desktop,
  sideBySide,
  compactPhone,
  wide,
  summary,
  eventCount,
  mailCount,
  avatar,
  appearance,
  onOrganize,
}: {
  desktop: boolean;
  sideBySide: boolean;
  compactPhone: boolean;
  wide: boolean;
  summary: string;
  eventCount: number;
  mailCount: number;
  avatar?: "sky" | "sand" | "lilac";
  appearance?: Parameters<typeof Mascot>[0]["appearance"];
  onOrganize: () => void;
}) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.sky,
          borderRadius: 24,
          padding: compactPhone ? 20 : desktop ? 24 : 32,
          minHeight: desktop ? 214 : 228,
          overflow: "hidden",
          gap: desktop ? 12 : 15,
        },
        s.row,
      ]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 14, zIndex: 1 }}>
        <View style={[s.row, { gap: 7 }]}>
          <Sparkles size={13} color={colors.accentDark} />
          <Text style={[s.label, { color: colors.accentDark }]}>Un peu de clarté, chaque jour</Text>
        </View>
        <View
          style={{
            flexDirection: sideBySide ? "row" : "column",
            alignItems: sideBySide ? "center" : "flex-start",
            gap: sideBySide ? 20 : 10,
          }}
        >
          <Text
            numberOfLines={sideBySide ? 1 : 3}
            style={{
              flex: sideBySide ? 1 : undefined,
              fontSize: wide ? 36 : compactPhone ? 27 : sideBySide ? 28 : desktop ? 32 : 29,
              lineHeight: wide ? 42 : compactPhone ? 34 : sideBySide ? 34 : desktop ? 39 : 36,
              letterSpacing: desktop ? -1.5 : -1.7,
              fontWeight: "500",
              color: colors.text,
            }}
          >
            {sideBySide ? (
              "Votre journée, plus légère."
            ) : desktop ? (
              "Votre journée, avec plus d’espace pour respirer."
            ) : (
              <>Votre journée, avec plus d’espace{"\n"}pour respirer.</>
            )}
          </Text>
          <Text
            style={[
              s.muted,
              {
                maxWidth: sideBySide ? (wide ? 310 : 250) : 420,
                color: colors.muted,
                flexShrink: 1,
              },
            ]}
          >
            {summary}
          </Text>
        </View>
        <Button
          onPress={onOrganize}
          icon={Sparkles}
          primary
          style={{ alignSelf: "flex-start", marginTop: desktop ? 2 : 5 }}
        >
          Organiser ma journée
        </Button>
      </View>
      {wide && (
        <View style={{ width: 210, height: 190, alignItems: "center", justifyContent: "center" }}>
          <View
            accessible={false}
            style={{
              position: "absolute",
              width: 180,
              height: 180,
              borderRadius: 100,
              backgroundColor: colors.accent,
            }}
          />
          <View
            accessible={false}
            style={{
              position: "absolute",
              width: 145,
              height: 145,
              borderRadius: 80,
              borderWidth: 1,
              borderColor: colors.line,
            }}
          />
          <Mascot size={88} variant={avatar} appearance={appearance} />
          <View
            style={[
              s.row,
              {
                position: "absolute",
                top: 14,
                left: -15,
                padding: 10,
                gap: 7,
                backgroundColor: colors.card,
                borderRadius: 13,
                transform: [{ rotate: "-7deg" }],
              },
            ]}
          >
            <Check size={14} color={colors.accentDark} />
            <Text style={s.small}>
              {eventCount} événement{eventCount === 1 ? "" : "s"} aujourd’hui
            </Text>
          </View>
          <View
            style={[
              s.row,
              {
                position: "absolute",
                bottom: 12,
                right: -8,
                padding: 10,
                gap: 7,
                backgroundColor: colors.card,
                borderRadius: 13,
                transform: [{ rotate: "5deg" }],
              },
            ]}
          >
            <Mail size={15} color={colors.accentDark} />
            <Text style={s.small}>
              {mailCount} non lu{mailCount === 1 ? "" : "s"}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

function SummaryCard({
  label,
  value,
  note,
  icon: Icon,
  tint,
  width,
  phone,
  onPress,
}: {
  label: string;
  value: number;
  note: string;
  icon: typeof Mail;
  tint: string;
  width: number | `${number}%`;
  phone: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir ${label.toLowerCase()} : ${note}`}
      onPress={onPress}
      style={{ flexGrow: 1, flexBasis: width, minWidth: phone ? 180 : 170 }}
    >
      <Card
        style={{
          padding: phone ? 21 : 18,
          height: phone ? 126 : undefined,
          minHeight: phone ? undefined : 122,
          gap: 6,
        }}
      >
        <View style={s.between}>
          <Text style={[s.label, { fontSize: 12, letterSpacing: 0.6 }]}>{label}</Text>
          <View
            style={[s.iconBox, { width: 31, height: 31, borderRadius: 10, backgroundColor: tint }]}
          >
            <Icon size={15} color={colors.text} />
          </View>
        </View>
        <Text
          style={{
            fontSize: phone ? 29 : 27,
            color: colors.text,
            letterSpacing: -1,
            marginTop: -2,
          }}
        >
          {String(value).padStart(2, "0")}
        </Text>
        <Text style={[s.small, { marginTop: phone ? 3 : 1 }]}>{note}</Text>
      </Card>
    </Pressable>
  );
}

function AgendaCard({
  events,
  onCreate,
  onAll,
}: {
  events: ReturnType<typeof selectTodayEvents>;
  onCreate: () => void;
  onAll: () => void;
}) {
  return (
    <Card style={{ flex: 1 }}>
      <SectionHeading title="Dans votre calendrier" action="Tout le calendrier" onPress={onAll} />
      {events.length ? (
        events
          .slice(0, 3)
          .map((event, index) => <AgendaRow key={event.id} event={event} index={index} />)
      ) : (
        <Empty
          icon={CalendarDays}
          title="Un peu d’espace"
          detail="Aucun événement prévu aujourd’hui."
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Créer un événement dans le calendrier"
        accessibilityHint="Ouvrir le formulaire de création d’événement."
        onPress={onCreate}
        style={[
          s.row,
          {
            gap: 8,
            minHeight: layoutTokens.minTouchTarget,
            paddingTop: 15,
            marginTop: 9,
            borderTopWidth: 1,
            borderTopColor: colors.line,
          },
        ]}
      >
        <Plus size={15} color={colors.muted} />
        <Text style={s.small}>Prévoir un moment</Text>
      </Pressable>
    </Card>
  );
}

function MailCard({
  messages,
  openMessage,
  onAll,
}: {
  messages: ReturnType<typeof useWorkspace>["workspace"]["mail"];
  openMessage: (mail: (typeof messages)[number]) => void;
  onAll: () => void;
}) {
  return (
    <Card style={{ flex: 1 }}>
      <SectionHeading
        title="Dans votre boîte de réception"
        action="Ouvrir le courrier"
        onPress={onAll}
      />
      {messages.length ? (
        messages.slice(0, 3).map((mail, index) => (
          <Pressable
            key={mail.id}
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir le message de ${mail.sender} : ${mail.subject}${mail.unread ? ", non lu" : ""}`}
            onPress={() => openMessage(mail)}
            style={[
              s.row,
              {
                gap: 12,
                paddingVertical: 13,
                borderTopWidth: index ? 1 : 0,
                borderTopColor: colors.line,
              },
            ]}
          >
            <Avatar name={mail.sender} index={index} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <View style={s.between}>
                <Text
                  numberOfLines={1}
                  style={[s.text, { fontSize: 12, fontWeight: "600", flex: 1 }]}
                >
                  {mail.sender}
                </Text>
                <Text style={s.small}>{timeLabel(mail.date)}</Text>
              </View>
              <Text numberOfLines={1} style={[s.text, { fontSize: 12, lineHeight: 18 }]}>
                {mail.subject}
              </Text>
              <Text numberOfLines={1} style={s.small}>
                {mail.body.replace(/\n/g, " ")}
              </Text>
            </View>
            {mail.unread && (
              <View
                accessible={false}
                style={{ width: 5, height: 5, borderRadius: 4, backgroundColor: colors.focus }}
              />
            )}
          </Pressable>
        ))
      ) : (
        <Empty
          icon={Inbox}
          title="Votre boîte est calme"
          detail="Connectez Google dans Applications pour afficher vos messages ici."
        />
      )}
    </Card>
  );
}

function SuggestionsCard({ onAsk }: { onAsk: (prompt: string) => void }) {
  const suggestions = [
    "Qu’est-ce qui mérite mon attention aujourd’hui ?",
    "Aide-moi à faire le tri dans mes courriels",
    "Montre-moi mes documents récents",
  ];
  return (
    <Card style={{ flex: 1, backgroundColor: colors.orange }}>
      <SectionHeading title="Un coup de main pour les petites choses" />
      <Text style={[s.muted, { marginBottom: 15 }]}>
        Dites-moi ce que vous avez en tête. Je m’occupe du reste.
      </Text>
      {suggestions.map((prompt) => (
        <Pressable
          key={prompt}
          accessibilityRole="button"
          accessibilityLabel={`Demander à Alineo : ${prompt}`}
          accessibilityHint="Ouvrir cette suggestion dans le chat."
          onPress={() => onAsk(prompt)}
          style={[
            s.between,
            { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 13 },
          ]}
        >
          <Text style={[s.text, { fontSize: 12, flex: 1 }]}>{prompt}</Text>
          <ArrowUpRight size={15} color={colors.muted} />
        </Pressable>
      ))}
    </Card>
  );
}

function ApprovalsCard({
  pending,
  activity,
  openReview,
  onAll,
}: {
  pending: ReturnType<typeof useWorkspace>["workspace"]["actions"];
  activity: ReturnType<typeof useWorkspace>["workspace"]["activity"];
  openReview: (action: (typeof pending)[number]) => void;
  onAll: () => void;
}) {
  return (
    <Card style={{ flex: 1 }}>
      <SectionHeading
        title={pending.length ? "À valider" : "Activité récente"}
        action="Tout afficher"
        onPress={onAll}
      />
      {pending.length
        ? pending
            .slice(0, 3)
            .map((action) => (
              <LinkRow
                key={action.id}
                title={action.title}
                detail="Préparée · en attente de votre validation"
                onPress={() => openReview(action)}
                icon={ShieldCheck}
                tint={colors.lavender}
              />
            ))
        : activity.slice(0, 3).map((item) => (
            <View key={item.id} style={[s.row, { gap: 13, paddingVertical: 12 }]}>
              <View style={[s.iconBox, { width: 32, height: 32, backgroundColor: colors.green }]}>
                <Check size={14} color={colors.text} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.text, { fontSize: 12 }]}>{item.title}</Text>
                <Text style={s.small}>{relativeDate(item.date)}</Text>
              </View>
            </View>
          ))}
      {!pending.length && !activity.length && (
        <Text style={s.muted}>
          Votre espace est prêt. Les actions et leurs résultats apparaîtront dans votre activité.
        </Text>
      )}
    </Card>
  );
}

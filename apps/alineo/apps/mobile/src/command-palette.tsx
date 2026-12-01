import {
  Bell,
  CalendarDays,
  Command as CommandIcon,
  HelpCircle,
  MessageCircle,
  Plus,
  Search,
  X,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  isCommandPaletteShortcut,
  isEditableTarget,
  isShortcutHelpShortcut,
} from "./keyboard-shortcuts";
import { useFuseThread } from "./threads";
import { Button, colors, IconButton, s } from "./ui";
import { useWorkspace } from "./workspace";

type PaletteCommand = {
  id: string;
  label: string;
  detail: string;
  icon: typeof Search;
  run: () => void;
};

export function CommandPalette() {
  const { navigate, open } = useWorkspace();
  const { start } = useFuseThread();
  const [openPalette, setOpenPalette] = useState(false);
  const [openHelp, setOpenHelp] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<TextInput>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: "today",
        label: "Aujourd’hui",
        detail: "Ouvrir le tableau de bord",
        icon: CalendarDays,
        run: () => navigate("today"),
      },
      {
        id: "chat",
        label: "Chat",
        detail: "Ouvrir la conversation principale",
        icon: MessageCircle,
        run: () => navigate("chat"),
      },
      {
        id: "vision",
        label: "Vision",
        detail: "Gérer les pratiques et les routines",
        icon: Search,
        run: () => navigate("vision"),
      },
      {
        id: "focus",
        label: "Focus",
        detail: "Ouvrir le minuteur et l’historique",
        icon: Search,
        run: () => navigate("focus"),
      },
      {
        id: "prayer",
        label: "Prière",
        detail: "Ouvrir l’espace d’intercession",
        icon: Search,
        run: () => navigate("prayer"),
      },
      {
        id: "activity",
        label: "Activité",
        detail: "Consulter les tâches et validations",
        icon: Search,
        run: () => navigate("activity"),
      },
      {
        id: "ideas",
        label: "Idées",
        detail: "Consulter les suggestions",
        icon: Search,
        run: () => navigate("ideas"),
      },
      {
        id: "goals",
        label: "Projets",
        detail: "Ouvrir les projets et objectifs",
        icon: Search,
        run: () => navigate("goals"),
      },
      {
        id: "apps",
        label: "Applications",
        detail: "Gérer les connexions et préférences",
        icon: Search,
        run: () => navigate("apps"),
      },
      {
        id: "mail",
        label: "Courrier",
        detail: "Ouvrir la boîte de réception",
        icon: Search,
        run: () => navigate("mail"),
      },
      {
        id: "calendar",
        label: "Calendrier",
        detail: "Ouvrir le calendrier",
        icon: CalendarDays,
        run: () => navigate("calendar"),
      },
      {
        id: "browser",
        label: "Navigateur",
        detail: "Ouvrir les sessions de navigation",
        icon: Search,
        run: () => navigate("browser"),
      },
      {
        id: "files",
        label: "Fichiers",
        detail: "Consulter les documents",
        icon: Search,
        run: () => navigate("files"),
      },
      {
        id: "knowledge",
        label: "Bibliothèque",
        detail: "Rechercher dans les sources privées",
        icon: Search,
        run: () => navigate("knowledge"),
      },
      {
        id: "new-thread",
        label: "Nouvelle conversation",
        detail: "Créer une conversation séparée",
        icon: Plus,
        run: () => {
          void start().then((started) => {
            if (started) navigate("chat");
          });
        },
      },
      {
        id: "notifications",
        label: "Notifications",
        detail: "Ouvrir les éléments à consulter",
        icon: Bell,
        run: () => open({ type: "notifications" }),
      },
    ],
    [navigate, open, start],
  );
  const filtered = commands.filter((item) =>
    `${item.label} ${item.detail}`
      .toLocaleLowerCase("fr-FR")
      .includes(query.trim().toLocaleLowerCase("fr-FR")),
  );

  const anyModalOpen = openPalette || openHelp;

  useEffect(() => {
    if (!anyModalOpen) return;
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const target = previousFocus.current;
      previousFocus.current = null;
      window.requestAnimationFrame(() => target?.focus());
    };
  }, [anyModalOpen]);

  useEffect(() => {
    if (!openPalette) return;
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [openPalette]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (openPalette) {
        if (event.key === "Escape") {
          event.preventDefault();
          setOpenPalette(false);
          setQuery("");
        } else if (event.key === "ArrowDown" && filtered.length) {
          event.preventDefault();
          setActiveIndex((index) => (index + 1) % filtered.length);
        } else if (event.key === "ArrowUp" && filtered.length) {
          event.preventDefault();
          setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
        } else if (event.key === "Enter" && filtered[activeIndex]) {
          event.preventDefault();
          filtered[activeIndex].run();
          setOpenPalette(false);
          setQuery("");
        }
        return;
      }
      if (openHelp) {
        if (event.key === "Escape") {
          event.preventDefault();
          setOpenHelp(false);
        }
        return;
      }
      if (isEditableTarget(event.target)) return;
      if (isCommandPaletteShortcut(event)) {
        event.preventDefault();
        setQuery("");
        setActiveIndex(0);
        setOpenPalette(true);
      } else if (isShortcutHelpShortcut(event)) {
        event.preventDefault();
        setOpenHelp(true);
      }
    };
    if (Platform.OS === "web" && typeof document !== "undefined")
      document.addEventListener("keydown", onKeyDown);
    return () => {
      if (Platform.OS === "web" && typeof document !== "undefined")
        document.removeEventListener("keydown", onKeyDown);
    };
  }, [openPalette, openHelp, filtered, activeIndex]);

  useEffect(() => setActiveIndex(0), [query]);

  const closePalette = () => {
    setOpenPalette(false);
    setQuery("");
  };
  return (
    <>
      <Modal transparent visible={openPalette} animationType="fade" onRequestClose={closePalette}>
        <View
          style={{
            flex: 1,
            justifyContent: "flex-start",
            alignItems: "center",
            padding: 24,
            paddingTop: "12%",
            backgroundColor: "rgba(0,0,0,0.68)",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer la palette de commandes"
            onPress={closePalette}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View
            role="dialog"
            aria-modal={true}
            accessibilityViewIsModal
            accessibilityLabel="Palette de commandes"
            style={{
              width: "100%",
              maxWidth: 620,
              maxHeight: "76%",
              borderRadius: 20,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.card,
              overflow: "hidden",
              zIndex: 1,
            }}
          >
            <View
              style={[
                s.row,
                {
                  paddingHorizontal: 16,
                  minHeight: 60,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.line,
                  gap: 10,
                },
              ]}
            >
              <Search size={18} color={colors.muted} />
              <TextInput
                ref={inputRef}
                accessibilityLabel="Rechercher une commande"
                value={query}
                onChangeText={setQuery}
                placeholder="Rechercher une section ou une action…"
                placeholderTextColor={colors.muted}
                style={
                  {
                    flex: 1,
                    minHeight: 48,
                    color: colors.text,
                    fontSize: 15,
                    outlineStyle: "none",
                  } as never
                }
              />
              <IconButton
                icon={HelpCircle}
                label="Afficher l’aide clavier"
                onPress={() => {
                  setOpenPalette(false);
                  setOpenHelp(true);
                }}
              />
              <Text style={s.small}>Échap</Text>
            </View>
            <ScrollView
              accessibilityRole="list"
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ padding: 8 }}
            >
              {filtered.length ? (
                filtered.map((item, index) => {
                  const Icon = item.icon;
                  const active = index === activeIndex;
                  return (
                    <Pressable
                      key={item.id}
                      role="option"
                      aria-selected={active}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.label}. ${item.detail}`}
                      onHoverIn={() => setActiveIndex(index)}
                      onPress={() => {
                        item.run();
                        closePalette();
                      }}
                      style={({ pressed }) => ({
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        minHeight: 56,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        backgroundColor: active || pressed ? colors.raised : "transparent",
                      })}
                    >
                      <Icon size={18} color={colors.accentDark} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[s.text, { fontWeight: active ? "700" : "500" }]}>
                          {item.label}
                        </Text>
                        <Text style={s.small}>{item.detail}</Text>
                      </View>
                      {item.id === "new-thread" && <CommandIcon size={14} color={colors.muted} />}
                    </Pressable>
                  );
                })
              ) : (
                <Text style={[s.muted, { padding: 18 }]}>
                  Aucune commande ne correspond à cette recherche.
                </Text>
              )}
            </ScrollView>
            <View
              style={[
                s.row,
                { gap: 16, padding: 12, borderTopWidth: 1, borderTopColor: colors.line },
              ]}
            >
              <Text style={s.small}>↑ ↓ parcourir</Text>
              <Text style={s.small}>Entrée ouvrir</Text>
              <Text style={s.small}>Échap fermer</Text>
              <Text style={[s.small, { marginLeft: "auto" }]}>⌘K / Ctrl+K</Text>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        transparent
        visible={openHelp}
        animationType="fade"
        onRequestClose={() => setOpenHelp(false)}
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            backgroundColor: "rgba(0,0,0,0.68)",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer l’aide clavier"
            onPress={() => setOpenHelp(false)}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View
            role="dialog"
            aria-modal={true}
            accessibilityViewIsModal
            accessibilityLabel="Aide clavier"
            style={{
              width: "100%",
              maxWidth: 520,
              padding: 22,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.card,
              gap: 14,
              zIndex: 1,
            }}
          >
            <View style={[s.row, { justifyContent: "space-between", gap: 10 }]}>
              <View style={[s.row, { gap: 9 }]}>
                <HelpCircle size={20} color={colors.accentDark} />
                <Text style={s.heading}>Raccourcis clavier</Text>
              </View>
              <IconButton
                icon={X}
                label="Fermer l’aide clavier"
                onPress={() => setOpenHelp(false)}
              />
            </View>
            <Text style={s.muted}>
              Ces raccourcis ne se déclenchent pas pendant la saisie dans un champ.
            </Text>
            <View style={{ gap: 9 }}>
              <ShortcutRow keys="⌘K / Ctrl+K" action="Ouvrir la palette de commandes" />
              <ShortcutRow keys="?" action="Afficher cette aide" />
              <ShortcutRow keys="↑ / ↓ puis Entrée" action="Parcourir et lancer une commande" />
              <ShortcutRow keys="Échap" action="Fermer une palette ou un panneau" />
              <ShortcutRow
                keys="Entrée / Maj+Entrée"
                action="Envoyer / ajouter une ligne dans le chat"
              />
            </View>
            <Button primary onPress={() => setOpenHelp(false)}>
              Fermer
            </Button>
          </View>
        </View>
      </Modal>
    </>
  );
}

function ShortcutRow({ keys, action }: { keys: string; action: string }) {
  return (
    <View
      style={[
        s.row,
        {
          justifyContent: "space-between",
          gap: 12,
          paddingVertical: 7,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        },
      ]}
    >
      <Text style={s.muted}>{action}</Text>
      <Text style={[s.text, { fontWeight: "700" }]}>{keys}</Text>
    </View>
  );
}

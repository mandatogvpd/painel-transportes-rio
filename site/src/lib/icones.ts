// Ícones (Hugeicons, traço fino) de cada aba e de cada grupo do menu.
import {
  Alert02Icon,
  Analytics01Icon,
  ArrowDataTransferHorizontalIcon,
  BookOpen01Icon,
  Building03Icon,
  Bus01Icon,
  Bus03Icon,
  Calculator01Icon,
  DatabaseIcon,
  FireIcon,
  LegalDocument01Icon,
  Home01Icon,
  GpsSignal01Icon,
  MapsLocation01Icon,
  MoneyBag02Icon,
  PoliceBadgeIcon,
  RankingIcon,
  ShieldKeyIcon,
  StarIcon,
  TicketStarIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

export const ICONE_ABA: Record<string, unknown> = {
  "/painel/": Home01Icon,
  "/qualidade/": StarIcon,
  "/consorcios/": Building03Icon,
  "/rankings/": RankingIcon,
  "/comparar/": ArrowDataTransferHorizontalIcon,
  "/": GpsSignal01Icon,
  "/mapa/": GpsSignal01Icon,
  "/mapa-de-calor/": FireIcon,
  "/demanda/": UserGroupIcon,
  "/gratuidade-e-integracao/": TicketStarIcon,
  "/brt/": Bus03Icon,
  "/subsidio/": MoneyBag02Icon,
  "/fiscalizacao/": PoliceBadgeIcon,
  "/frota/": Bus01Icon,
  "/glossario/": BookOpen01Icon,
  "/sobre-os-dados/": DatabaseIcon,
  "/como-calculamos/": Calculator01Icon,
  "/privacidade/": ShieldKeyIcon,
  "/termos/": LegalDocument01Icon,
};

export const ICONE_GRUPO: Record<string, unknown> = {
  Início: Home01Icon,
  Qualidade: StarIcon,
  Passageiros: MapsLocation01Icon,
  "Dinheiro e fiscalização": MoneyBag02Icon,
  "Entenda os dados": Analytics01Icon,
};

export const ICONE_AVISO = Alert02Icon;

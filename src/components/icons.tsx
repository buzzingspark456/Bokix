import React from 'react';
import type { IconType, IconBaseProps } from 'react-icons';
import { SiShopify } from 'react-icons/si';
import {
  MdOutlineDrafts, MdOutlineBarChart, MdOutlineUploadFile, MdCalendarMonth, MdCookie, MdEmail, MdAccountBalance, MdMoreHoriz, MdOutlineBadge,
  MdOutlineEditNote, MdOutlineTask, MdOutlineHome, MdOutlineStorefront, MdOutlineShoppingBag, MdMoreTime, MdPayments, MdPersonAddAlt1, MdPostAdd, MdUploadFile,
  MdOutlineAccessTime, MdOutlineAccountBalance, MdOutlineAccountBalanceWallet, MdOutlineAccountTree,
  MdOutlineAdd, MdOutlineAlarm, MdOutlineApartment,
  MdOutlineAreaChart, MdOutlineArrowBack, MdOutlineArrowCircleDown, MdOutlineArrowCircleUp,
  MdOutlineArrowForward, MdOutlineAssessment, MdOutlineAssignment, MdOutlineAssignmentTurnedIn,
  MdOutlineAttachFile, MdOutlineAutoAwesome, MdOutlineAutorenew, MdOutlineCable,
  MdOutlineBalance, MdOutlineBeachAccess, MdOutlineBolt, MdOutlineBook,
  MdOutlineBugReport, MdOutlineCalculate, MdOutlineCalendarToday, MdOutlineCancel,
  MdOutlineChatBubbleOutline, MdOutlineCheck, MdOutlineCheckCircle, MdOutlineChecklist,
  MdOutlineCircle, MdOutlineClose, MdOutlineCloudUpload, MdOutlineConstruction,
  MdOutlineContentCopy, MdOutlineCookie, MdOutlineCreateNewFolder, MdOutlineCreditCard, MdOutlineFolder,
  MdOutlinePlayCircle, MdOutlineDarkMode, MdOutlineDashboard, MdOutlineDashboardCustomize, MdOutlineDelete,
  MdOutlineDeleteSweep, MdOutlineDescription, MdOutlineDns, MdOutlineDoNotDisturb, MdOutlineDocumentScanner,
  MdOutlineEdit, MdOutlineErrorOutline, MdOutlineEvent, MdOutlineFactCheck, MdOutlineFingerprint,
  MdOutlineFileDownload, MdOutlineFileUpload, MdOutlineGppMaybe, MdOutlineGroups, MdOutlineHandshake,
  MdOutlineHelpOutline, MdOutlineImage, MdOutlineInbox, MdOutlineInfo,
  MdOutlineInsertChartOutlined, MdOutlineInventory2, MdOutlineKeyboardArrowDown, MdOutlineKeyboardArrowLeft,
  MdOutlineKeyboardArrowRight, MdOutlineKeyboardArrowUp, MdOutlineLaptop, MdOutlineLayers,
  MdOutlineLightMode, MdOutlineLink, MdOutlineLocalOffer, MdOutlineLocalShipping,
  MdOutlineLock, MdOutlineLogin, MdOutlineLogout, MdOutlineMail,
  MdOutlineManageAccounts, MdOutlineMenu, MdOutlineMenuBook, MdOutlineMoveToInbox,
  MdOutlineMoreVert, MdOutlineNorthEast, MdOutlineNotifications, MdOutlineOpenInFull,
  MdOutlineOpenInNew, MdOutlineOutbox, MdOutlinePalette, MdOutlinePayments, MdOutlinePendingActions,
  MdOutlinePeopleOutline, MdOutlinePercent, MdOutlinePersonAddAlt, MdOutlinePersonOff,
  MdOutlinePersonOutline, MdOutlinePhotoCamera, MdOutlinePieChart,
  MdOutlinePowerSettingsNew, MdOutlinePrint, MdOutlinePublic, MdOutlineReceipt,
  MdOutlineReceiptLong, MdOutlineRefresh, MdOutlineRemove, MdOutlineRemoveModerator,
  MdOutlineReplay, MdOutlineReportGmailerrorred, MdOutlineReportProblem, MdOutlineRequestQuote,
  MdOutlineRocketLaunch, MdOutlineSave, MdOutlineSavings, MdOutlineSchema, MdOutlineSchool,
  MdOutlineSearch, MdOutlineSend, MdOutlineSettings, MdOutlineShield,
  MdOutlineShowChart, MdOutlineSouthEast, MdOutlineStorage, MdOutlineSupport,
  MdOutlineTableChart, MdOutlineTag, MdOutlineTrendingDown, MdOutlineTrendingUp,
  MdOutlineTune, MdOutlineUndo, MdOutlineVerifiedUser,
  MdOutlineVideocam, MdOutlineViewColumn, MdOutlineVisibility, MdOutlineVisibilityOff,
  MdOutlineVpnKey, MdOutlineWarningAmber, MdOutlineWorkOutline, MdOutlineZoomIn,
  MdOutlineZoomOut, MdOutlineCrop,
  MdFilterList,
} from 'react-icons/md';

// Appens ikoner: Googles Material Icons (outlined), via react-icons/md, med
// samma namn som tidigare så att resten av koden inte behöver ändras. Ikonerna
// har ingen linjetjocklek, så `strokeWidth` ignoreras. En ikon ändras här på
// ett ställe, på alla sidor.
/** Ikonens egenskaper. strokeWidth och absoluteStrokeWidth finns kvar från de gamla ikonerna och ignoreras. */
export type IconProps = IconBaseProps & { strokeWidth?: number | string; absoluteStrokeWidth?: boolean };

function make(Icon: IconType, name: string) {
  const Component = ({ size = 24, strokeWidth: _strokeWidth, absoluteStrokeWidth: _absoluteStrokeWidth, color, className, style, ...rest }: IconProps) => (
    <Icon size={size} className={className} style={style} {...(color ? { color } : {})} {...rest} />
  );
  Component.displayName = name;
  return Component;
}

export const AlarmClock = make(MdOutlineAlarm, 'AlarmClock');
export const PlayCircle = make(MdOutlinePlayCircle, 'PlayCircle');
export const Fingerprint = make(MdOutlineFingerprint, 'Fingerprint');
// Fyllda varianter, för loggplattorna i Inställningar → Kopplingar.
export const CalendarFilled = make(MdCalendarMonth, 'CalendarFilled');
export const MailFilled = make(MdEmail, 'MailFilled');
export const BankFilled = make(MdAccountBalance, 'BankFilled');
export const AlertCircle = make(MdOutlineErrorOutline, 'AlertCircle');
export const AlertTriangle = make(MdOutlineWarningAmber, 'AlertTriangle');
export const AreaChart = make(MdOutlineAreaChart, 'AreaChart');
export const ArrowDownCircle = make(MdOutlineArrowCircleDown, 'ArrowDownCircle');
export const ArrowDownRight = make(MdOutlineSouthEast, 'ArrowDownRight');
export const ArrowDownToLine = make(MdOutlineMoveToInbox, 'ArrowDownToLine');
export const ArrowLeft = make(MdOutlineArrowBack, 'ArrowLeft');
export const ArrowRight = make(MdOutlineArrowForward, 'ArrowRight');
export const ArrowUpCircle = make(MdOutlineArrowCircleUp, 'ArrowUpCircle');
export const ArrowUpFromLine = make(MdOutlineOutbox, 'ArrowUpFromLine');
export const ArrowUpRight = make(MdOutlineNorthEast, 'ArrowUpRight');
export const Banknote = make(MdOutlinePayments, 'Banknote');
export const BarChart2 = make(MdOutlineInsertChartOutlined, 'BarChart2');
export const BarChart3 = make(MdOutlineInsertChartOutlined, 'BarChart3');
export const Bell = make(MdOutlineNotifications, 'Bell');
export const Book = make(MdOutlineBook, 'Book');
export const BookOpen = make(MdOutlineMenuBook, 'BookOpen');
export const Briefcase = make(MdOutlineWorkOutline, 'Briefcase');
export const Bug = make(MdOutlineBugReport, 'Bug');
export const Building2 = make(MdOutlineApartment, 'Building2');
export const Calculator = make(MdOutlineCalculate, 'Calculator');
export const Calendar = make(MdOutlineCalendarToday, 'Calendar');
export const CalendarClock = make(MdOutlineEvent, 'CalendarClock');
export const Camera = make(MdOutlinePhotoCamera, 'Camera');
export const Check = make(MdOutlineCheck, 'Check');
export const CheckCircle2 = make(MdOutlineCheckCircle, 'CheckCircle2');
export const ChevronDown = make(MdOutlineKeyboardArrowDown, 'ChevronDown');
export const ChevronLeft = make(MdOutlineKeyboardArrowLeft, 'ChevronLeft');
export const ChevronRight = make(MdOutlineKeyboardArrowRight, 'ChevronRight');
export const ChevronUp = make(MdOutlineKeyboardArrowUp, 'ChevronUp');
export const Circle = make(MdOutlineCircle, 'Circle');
export const CircleSlash = make(MdOutlineDoNotDisturb, 'CircleSlash');
export const ClipboardCheck = make(MdOutlineAssignmentTurnedIn, 'ClipboardCheck');
export const ClipboardList = make(MdOutlineAssignment, 'ClipboardList');
export const Clock = make(MdOutlineAccessTime, 'Clock');
export const Cog = make(MdOutlineSettings, 'Cog');
export const Columns3 = make(MdOutlineViewColumn, 'Columns3');
export const Cookie = make(MdOutlineCookie, 'Cookie');
export const CookieFilled = make(MdCookie, 'CookieFilled');
export const Copy = make(MdOutlineContentCopy, 'Copy');
export const CreditCard = make(MdOutlineCreditCard, 'CreditCard');
export const Database = make(MdOutlineStorage, 'Database');
export const Download = make(MdOutlineFileDownload, 'Download');
export const ExternalLink = make(MdOutlineOpenInNew, 'ExternalLink');
export const Eye = make(MdOutlineVisibility, 'Eye');
export const EyeOff = make(MdOutlineVisibilityOff, 'EyeOff');
export const FileBarChart = make(MdOutlineAssessment, 'FileBarChart');
export const FileCheck = make(MdOutlineFactCheck, 'FileCheck');
export const FileClock = make(MdOutlinePendingActions, 'FileClock');
export const FileDown = make(MdOutlineFileDownload, 'FileDown');
export const FileSpreadsheet = make(MdOutlineRequestQuote, 'FileSpreadsheet');
export const FileText = make(MdOutlineDescription, 'FileText');
export const FileWarning = make(MdOutlineReportProblem, 'FileWarning');
export const Folder = make(MdOutlineFolder, 'Folder');
export const FolderPlus = make(MdOutlineCreateNewFolder, 'FolderPlus');
export const FolderTree = make(MdOutlineAccountTree, 'FolderTree');
export const Globe = make(MdOutlinePublic, 'Globe');
export const Globe2 = make(MdOutlinePublic, 'Globe2');
export const GraduationCap = make(MdOutlineSchool, 'GraduationCap');
export const Hammer = make(MdOutlineConstruction, 'Hammer');
export const Handshake = make(MdOutlineHandshake, 'Handshake');
export const Hash = make(MdOutlineTag, 'Hash');
export const HelpCircle = make(MdOutlineHelpOutline, 'HelpCircle');
export const Image = make(MdOutlineImage, 'Image');
export const Inbox = make(MdOutlineInbox, 'Inbox');
export const Info = make(MdOutlineInfo, 'Info');
export const MailOpen = make(MdOutlineDrafts, 'MailOpen');
export const KeyRound = make(MdOutlineVpnKey, 'KeyRound');
export const Landmark = make(MdOutlineAccountBalance, 'Landmark');
export const Laptop = make(MdOutlineLaptop, 'Laptop');
export const Layers = make(MdOutlineLayers, 'Layers');
export const LayoutDashboard = make(MdOutlineDashboard, 'LayoutDashboard');
export const LayoutTemplate = make(MdOutlineDashboardCustomize, 'LayoutTemplate');
export const LifeBuoy = make(MdOutlineSupport, 'LifeBuoy');
export const LineChart = make(MdOutlineShowChart, 'LineChart');
export const Link2 = make(MdOutlineLink, 'Link2');
export const ListChecks = make(MdOutlineChecklist, 'ListChecks');
export const ListTree = make(MdOutlineAccountTree, 'ListTree');
export const Loader2 = make(MdOutlineAutorenew, 'Loader2');
export const Lock = make(MdOutlineLock, 'Lock');
export const LogIn = make(MdOutlineLogin, 'LogIn');
export const LogOut = make(MdOutlineLogout, 'LogOut');
export const Mail = make(MdOutlineMail, 'Mail');
export const MailWarning = make(MdOutlineReportGmailerrorred, 'MailWarning');
export const Maximize2 = make(MdOutlineOpenInFull, 'Maximize2');
export const Menu = make(MdOutlineMenu, 'Menu');
export const MessageSquare = make(MdOutlineChatBubbleOutline, 'MessageSquare');
export const Minus = make(MdOutlineRemove, 'Minus');
export const Moon = make(MdOutlineDarkMode, 'Moon');
export const MoreVertical = make(MdOutlineMoreVert, 'MoreVertical');
export const Package = make(MdOutlineInventory2, 'Package');
export const Store = make(MdOutlineStorefront, 'Store');
export const ShoppingBag = make(MdOutlineShoppingBag, 'ShoppingBag');
// Shopifys eget märke (Simple Icons), för kopplingen i Inställningar.
export const ShopifyMark = make(SiShopify, 'ShopifyMark');
export const PackageMinus = make(MdOutlineDeleteSweep, 'PackageMinus');
export const Palette = make(MdOutlinePalette, 'Palette');
export const Palmtree = make(MdOutlineBeachAccess, 'Palmtree');
export const Paperclip = make(MdOutlineAttachFile, 'Paperclip');
export const Pencil = make(MdOutlineEdit, 'Pencil');
export const Percent = make(MdOutlinePercent, 'Percent');
export const PieChart = make(MdOutlinePieChart, 'PieChart');
export const PiggyBank = make(MdOutlineSavings, 'PiggyBank');
export const Plug = make(MdOutlineCable, 'Plug');
export const Plus = make(MdOutlineAdd, 'Plus');
export const MoreHorizontal = make(MdMoreHoriz, 'MoreHorizontal');
export const Power = make(MdOutlinePowerSettingsNew, 'Power');
export const Printer = make(MdOutlinePrint, 'Printer');
export const Receipt = make(MdOutlineReceipt, 'Receipt');
export const ReceiptText = make(MdOutlineReceiptLong, 'ReceiptText');
export const RefreshCw = make(MdOutlineRefresh, 'RefreshCw');
export const Rocket = make(MdOutlineRocketLaunch, 'Rocket');
export const RotateCcw = make(MdOutlineReplay, 'RotateCcw');
export const Save = make(MdOutlineSave, 'Save');
export const Scale = make(MdOutlineBalance, 'Scale');
export const Crop = make(MdOutlineCrop, 'Crop');
export const ScanLine = make(MdOutlineDocumentScanner, 'ScanLine');
export const Search = make(MdOutlineSearch, 'Search');
export const Send = make(MdOutlineSend, 'Send');
export const Server = make(MdOutlineDns, 'Server');
export const Settings = make(MdOutlineSettings, 'Settings');
export const Settings2 = make(MdOutlineTune, 'Settings2');
export const Shield = make(MdOutlineShield, 'Shield');
export const ShieldAlert = make(MdOutlineGppMaybe, 'ShieldAlert');
export const ShieldCheck = make(MdOutlineVerifiedUser, 'ShieldCheck');
export const ShieldOff = make(MdOutlineRemoveModerator, 'ShieldOff');
export const SlidersHorizontal = make(MdOutlineTune, 'SlidersHorizontal');
// Filterknappen i listornas sökrad: egen symbol, så den inte förväxlas med kugghjulet (inställningar).
export const FilterList = make(MdFilterList, 'FilterList');
export const Sparkles = make(MdOutlineAutoAwesome, 'Sparkles');
export const Sun = make(MdOutlineLightMode, 'Sun');
export const Table2 = make(MdOutlineTableChart, 'Table2');
export const Tag = make(MdOutlineLocalOffer, 'Tag');
export const Trash2 = make(MdOutlineDelete, 'Trash2');
export const TrendingDown = make(MdOutlineTrendingDown, 'TrendingDown');
export const TrendingUp = make(MdOutlineTrendingUp, 'TrendingUp');
export const Truck = make(MdOutlineLocalShipping, 'Truck');
export const Undo2 = make(MdOutlineUndo, 'Undo2');
export const Upload = make(MdOutlineFileUpload, 'Upload');
export const UploadCloud = make(MdOutlineCloudUpload, 'UploadCloud');
export const User = make(MdOutlinePersonOutline, 'User');
export const UserCog = make(MdOutlineManageAccounts, 'UserCog');
export const UserPlus = make(MdOutlinePersonAddAlt, 'UserPlus');
export const UserRound = make(MdOutlinePersonOutline, 'UserRound');
export const UserX = make(MdOutlinePersonOff, 'UserX');
export const Users = make(MdOutlinePeopleOutline, 'Users');
export const UsersRound = make(MdOutlineGroups, 'UsersRound');
export const Video = make(MdOutlineVideocam, 'Video');
export const Wallet = make(MdOutlineAccountBalanceWallet, 'Wallet');
export const Workflow = make(MdOutlineSchema, 'Workflow');
export const X = make(MdOutlineClose, 'X');
export const XCircle = make(MdOutlineCancel, 'XCircle');
// Menyikonerna för Fakturor och Kvitton. De var tidigare varianter av ett
// dokument (sida med rader, lång kvittorem) och gick knappt att skilja åt i
// ikonfältet.
export const NavSalesIcon = make(MdOutlineStorefront, 'NavSalesIcon');
// 2026-10-18: Offerter är ett dokument med vikt hörn och en penna (ett
// utkast man skriver), Kundfakturor samma dokument med en bock. Pennan finns
// inte i react-icons/md, så den är Material Symbols "edit_document" (samma
// linjetjocklek som resten av menyn). Urklippsblocket med penna liknade
// Granskning (urklippsblock med bock) för mycket.
// 2026-11-20 (grundarens val): fyra tydligt olika ikoner. Offerter en
// anteckning med penna (ett utkast), Kundfakturor ett dokument med pil upp
// (går ut), Leverantörsfakturor sedlar (ska betalas), Underlag en låda med
// pil in. Inga dollartecken.
export const NavQuotesIcon = make(MdOutlineEditNote, 'NavQuotesIcon');
export const NavInvoicesIcon = make(MdOutlineTask, 'NavInvoicesIcon');
export const NavCustomerInvoicesIcon = make(MdOutlineDescription, 'NavCustomerInvoicesIcon');
export const NavSupplierInvoicesIcon = make(MdOutlinePayments, 'NavSupplierInvoicesIcon');
// Skatt och bokslut: en checklista, som sidans Att göra-lista.
// Rapporter: staplar utan ram (grundarens val E, 2026-11-20).
export const NavReportsIcon = make(MdOutlineBarChart, 'NavReportsIcon');
export const NavTaxesIcon = make(MdOutlineFactCheck, 'NavTaxesIcon');
export const NavPayrollIcon = make(MdOutlineBadge, 'NavPayrollIcon');

// Att göra på startsidan (2026-10-03): en egen ikon per sorts sak.
export const TodoOverdueIcon = make(MdOutlineAlarm, 'TodoOverdueIcon');
export const TodoReviewIcon = make(MdOutlineAssignmentTurnedIn, 'TodoReviewIcon');
export const TodoDraftIcon = make(MdOutlineEditNote, 'TodoDraftIcon');
export const TodoVatIcon = make(MdOutlinePercent, 'TodoVatIcon');
export const TodoPayrollIcon = make(MdOutlinePayments, 'TodoPayrollIcon');
export const TodoBankIcon = make(MdOutlineAccountBalance, 'TodoBankIcon');

// Hem på telefonens bottenrad: ett hus. På datorn heter samma sida Start och har rutnätsikonen.
export const NavHomeIcon = make(MdOutlineHome, 'NavHomeIcon');
export const NavReceiptsIcon = make(MdOutlineReceipt, 'NavReceiptsIcon');
// Underlag (nya): låda med pil in, underlag som kommer in (2026-11-20).
export const NavUnderlagIcon = make(MdOutlineMoveToInbox, 'NavUnderlagIcon');
// Snabbåtgärderna på startsidan: fyllda ikoner som syns tydligt vita på en färgad platta.
export const QuickNewInvoiceIcon = make(MdPostAdd, 'QuickNewInvoiceIcon');
export const QuickUploadReceiptIcon = make(MdUploadFile, 'QuickUploadReceiptIcon');
export const QuickNewContactIcon = make(MdPersonAddAlt1, 'QuickNewContactIcon');
export const QuickLogTimeIcon = make(MdMoreTime, 'QuickLogTimeIcon');
export const QuickRunPayrollIcon = make(MdPayments, 'QuickRunPayrollIcon');
export const Zap = make(MdOutlineBolt, 'Zap');
export const ZoomIn = make(MdOutlineZoomIn, 'ZoomIn');
export const ZoomOut = make(MdOutlineZoomOut, 'ZoomOut');

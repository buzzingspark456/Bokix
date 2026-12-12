// Typer som delas av AreaChart och BarChart (Tremor Raw, MIT). Bara typer.
import type React from 'react';
import type { ChartColor } from './utils/chartColors';

/** En rad i diagrammet: index-fältet (t.ex. månaden) och ett värde per kategori. */
export type ChartRow = Record<string, string | number | null | undefined>;

/** Ett värde i tooltipen, som diagrammen bygger det ur Recharts payload. */
export interface PayloadItem {
  category: string;
  value: number;
  index: string;
  color: ChartColor;
  type?: string;
  payload: ChartRow;
}

export interface TooltipProps {
  active: boolean | undefined;
  payload: PayloadItem[];
  label: string | number | undefined;
}

/** Klick på en stapel/punkt eller en kategori i förklaringen; null = avmarkerat. */
export type ChartEventProps = ({ eventType: 'category' | 'bar' | 'dot'; categoryClicked: string } & Record<string, unknown>) | null | undefined;

export type LegendPosition = 'left' | 'center' | 'right';

export interface LegendProps extends React.OlHTMLAttributes<HTMLOListElement> {
  categories: string[];
  colors?: ChartColor[];
  onClickLegendItem?: (category: string, color: ChartColor) => void;
  activeLegend?: string;
  enableLegendSlider?: boolean;
}

/** Recharts förklaringsrad, de fält förklaringen läser. */
export interface LegendPayloadItem { value: string; type?: string }

/** Ikonen i förklaringens bläddringsknappar. */
export type ScrollIcon = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

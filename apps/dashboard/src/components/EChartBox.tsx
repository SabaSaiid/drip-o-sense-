import * as echarts from "echarts";
import { useEffect, useRef } from "react";

export interface EChartBoxProps {
  option: echarts.EChartsCoreOption;
  height?: number;
  className?: string;
}

export function EChartBox({ option, height = 220, className }: EChartBoxProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={ref} style={{ height }} className={className ?? "w-full"} />;
}

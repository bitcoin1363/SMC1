import React, { useRef, useEffect } from 'react';
import { 
    createChart, 
    IChartApi, 
    ISeriesApi,
    CandlestickData, 
    Time, 
    LineStyle, 
    SeriesMarker, 
    ColorType, 
    MouseEventParams,
    UTCTimestamp,
    LineData,
    WhitespaceData,
    CandlestickSeriesOptions,
    DeepPartial
} from 'lightweight-charts';
import { Candle, ExecutedTrade, Drawing, Settings, POI } from '../types';

interface ChartContainerProps {
  settings: Settings;
  candleData: Candle[];
  trades: ExecutedTrade[];
  drawings: Drawing[];
  onReplayStartClick: (time: Time) => void;
  isReplayMode: boolean;
  isWaitingForReplayStart: boolean;
  isPlaying: boolean;
  replaySpeed: number;
  onPlayPause: () => void;
  onNext: () => void;
  onExitReplay: () => void;
  onSpeedChange: (speed: number) => void;
}

const ReplayControls: React.FC<{
    onPlayPause: () => void;
    onNext: () => void;
    onExit: () => void;
    onSpeedChange: (speed: number) => void;
    isPlaying: boolean;
    speed: number;
}> = ({ onPlayPause, onNext, onExit, onSpeedChange, isPlaying, speed }) => (
    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-gray-800 bg-opacity-80 backdrop-blur-sm p-2 rounded-lg shadow-2xl flex items-center gap-4 text-white z-20">
        <button onClick={onExit} title="Exit Replay" className="px-2 py-1 hover:bg-red-500 rounded">&times; Exit</button>
        <div className="flex items-center gap-2">
            <button onClick={onPlayPause} title={isPlaying ? 'Pause' : 'Play'} className="px-2 py-1 hover:bg-primary rounded">
                {isPlaying ? '❚❚' : '▶'}
            </button>
            <button onClick={onNext} title="Next Candle" className="px-2 py-1 hover:bg-primary rounded">
                ⏩
            </button>
        </div>
        <div className="flex items-center gap-2">
            <span className="text-xs">Speed</span>
            <input
                type="range"
                min="50"
                max="2000"
                step="50"
                value={2050 - speed}
                onChange={e => onSpeedChange(Number(e.target.value))}
                className="w-24"
            />
        </div>
    </div>
);

const ChartContainer: React.FC<ChartContainerProps> = ({
  settings,
  candleData,
  trades,
  drawings,
  onReplayStartClick,
  isReplayMode,
  isWaitingForReplayStart,
  isPlaying,
  replaySpeed,
  onPlayPause,
  onNext,
  onExitReplay,
  onSpeedChange
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const poiSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const slSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const tpSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const entrySeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: settings.theme === 'dark' ? '#131722' : '#ffffff' },
        textColor: settings.theme === 'dark' ? '#d1d4dc' : '#131722',
      },
      grid: {
        vertLines: { color: settings.theme === 'dark' ? '#2A2E39' : '#E6E6E6' },
        horzLines: { color: settings.theme === 'dark' ? '#2A2E39' : '#E6E6E6' },
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: true,
      },
    });
    chartRef.current = chart;

    const candleSeries = (chart as any).addCandlestickSeries({
      upColor: '#26a69a', downColor: '#ef5350',
      borderDownColor: '#ef5350', borderUpColor: '#26a69a',
      wickDownColor: '#ef5350', wickUpColor: '#26a69a',
    });
    candleSeriesRef.current = candleSeries;

    const poiSeries = (chart as any).addCandlestickSeries({
        upColor: 'rgba(156, 39, 176, 0.2)', downColor: 'rgba(156, 39, 176, 0.2)',
        wickVisible: false, borderVisible: false, priceLineVisible: false, lastValueVisible: false,
    });
    poiSeriesRef.current = poiSeries;

    const slSeries = (chart as any).addLineSeries({
      color: '#ef5350',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    slSeriesRef.current = slSeries;

    const tpSeries = (chart as any).addLineSeries({
      color: '#26a69a',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    tpSeriesRef.current = tpSeries;
    
    const entrySeries = (chart as any).addLineSeries({
      color: '#2962ff',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      lastValueVisible: false,
      priceLineVisible: false,
    });
    entrySeriesRef.current = entrySeries;

    const handleResize = () => {
      if (chartContainerRef.current) chart.resize(chartContainerRef.current.clientWidth, chartContainerRef.current.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    chart.subscribeClick((param: MouseEventParams) => {
        if (isWaitingForReplayStart && param.time) onReplayStartClick(param.time);
    });

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.theme, isWaitingForReplayStart]);

  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const poiSeries = poiSeriesRef.current;
    const slSeries = slSeriesRef.current;
    const tpSeries = tpSeriesRef.current;
    const entrySeries = entrySeriesRef.current;

    if (!chart || !candleSeries || !poiSeries || !slSeries || !tpSeries || !entrySeries) return;

    chart.applyOptions({
        layout: {
            background: { type: ColorType.Solid, color: settings.theme === 'dark' ? '#131722' : '#ffffff' },
            textColor: settings.theme === 'dark' ? '#d1d4dc' : '#131722',
        },
        grid: {
            vertLines: { color: settings.theme === 'dark' ? '#2A2E39' : '#E6E6E6' },
            horzLines: { color: settings.theme === 'dark' ? '#2A2E39' : '#E6E6E6' },
        },
    });

    // Clear previous drawings
    (candleSeries as any).setMarkers([]);
    poiSeries.setData([]);

    // Set candle data first
    const formattedCandleData = candleData.map(c => ({
        time: (c.time as number) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close
    }));
    candleSeries.setData(formattedCandleData);
    
    // Create and set trade entry/exit markers
    const tradeMarkers: SeriesMarker<UTCTimestamp>[] = [];
    if(trades && trades.length > 0) {
        trades.forEach(trade => {
            const isBullish = trade.type === 'Bullish';
            if(trade.signalTime) {
                tradeMarkers.push({
                    time: trade.signalTime as UTCTimestamp,
                    position: isBullish ? 'belowBar' : 'aboveBar',
                    color: isBullish ? '#82b1ff' : '#ff8a80',
                    shape: isBullish ? 'arrowUp' : 'arrowDown',
                });
            }
            if(trade.entryTime) {
                tradeMarkers.push({
                    time: trade.entryTime as UTCTimestamp,
                    position: isBullish ? 'belowBar' : 'aboveBar',
                    color: isBullish ? '#2962ff' : '#d50000',
                    shape: 'circle',
                    text: 'Entry'
                });
            }
            if (trade.exitTime && trade.outcome !== 'Open') {
                 tradeMarkers.push({
                    time: trade.exitTime as UTCTimestamp,
                    position: isBullish ? 'aboveBar' : 'belowBar',
                    color: trade.outcome === 'Win' ? '#26a69a' : '#ef5350',
                    shape: isBullish ? 'arrowDown' : 'arrowUp',
                    text: 'Exit'
                });
            }
        });
        (candleSeries as any).setMarkers(tradeMarkers);
    }
    

    // Create SL/TP/Entry line segments
    const slData: (LineData | WhitespaceData)[] = [];
    const tpData: (LineData | WhitespaceData)[] = [];
    const entryData: (LineData | WhitespaceData)[] = [];
    const lastCandleTime = candleData.length > 0 ? candleData[candleData.length - 1].time : undefined;

    // Filter for trades that have an entry and sort them chronologically
    const executedTrades = trades.filter(t => t.entryTime).sort((a, b) => (a.entryTime as number) - (b.entryTime as number));

    executedTrades.forEach((trade, index) => {
        // Determine the end time for the lines for the current trade.
        // It extends to the start of the next trade, or to the end of the chart.
        const nextTrade = executedTrades[index + 1];
        const endTime = nextTrade ? nextTrade.entryTime : lastCandleTime;

        if (trade.entryTime && endTime && (endTime as number) > (trade.entryTime as number)) {
            // Add data points for the SL line segment
            slData.push({ time: trade.entryTime as UTCTimestamp, value: trade.slPrice });
            slData.push({ time: endTime as UTCTimestamp, value: trade.slPrice });
            slData.push({ time: endTime as UTCTimestamp }); // Whitespace to create a gap

            // Add data points for the TP line segment
            tpData.push({ time: trade.entryTime as UTCTimestamp, value: trade.tpPrice });
            tpData.push({ time: endTime as UTCTimestamp, value: trade.tpPrice });
            tpData.push({ time: endTime as UTCTimestamp }); // Whitespace to create a gap

            // Add data points for the Entry line segment
            entryData.push({ time: trade.entryTime as UTCTimestamp, value: trade.entryPrice });
            entryData.push({ time: endTime as UTCTimestamp, value: trade.entryPrice });
            entryData.push({ time: endTime as UTCTimestamp }); // Whitespace to create a gap
        }
    });
    
    slSeries.setData(slData);
    tpSeries.setData(tpData);
    entrySeries.setData(entryData);
    
    const poiData: CandlestickData[] = [];
    drawings.forEach(drawing => {
        if (drawing.type === 'BOS' || drawing.type === 'CHoCH') {
            // Intentionally not rendered for a cleaner chart
        } else if (drawing.type === 'POI') {
            // POIs are intentionally not rendered to keep the chart clean,
            // as per user request. The analysis logic remains active.
        }
    });
    
    poiSeries.setData(poiData);

    if (candleData.length > 1) {
      chart.timeScale().setVisibleRange({ from: candleData[0].time, to: candleData[candleData.length - 1].time });
    }

  }, [candleData, trades, drawings, settings.theme]);

  return (
    <div className="w-full h-full relative">
        {isWaitingForReplayStart && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-blue-500 text-white text-sm font-bold px-4 py-2 rounded-md shadow-lg z-20">
                Click on the chart to select a starting point
            </div>
        )}
        <div ref={chartContainerRef} className="w-full h-full" />
        {isReplayMode && (
             <ReplayControls
                onPlayPause={onPlayPause}
                onNext={onNext}
                onExit={onExitReplay}
                onSpeedChange={onSpeedChange}
                isPlaying={isPlaying}
                speed={replaySpeed}
            />
        )}
    </div>
  );
};

export default ChartContainer;

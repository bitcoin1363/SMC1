import React, { useState, useEffect, useCallback } from 'react';
import { Settings, ChartData, SMCAnalysisResult, BacktestResults, OptimizerSettings, OptimizationResults, ExecutedTrade, TradeSignal, Candle } from './types';
import Controls from './components/Controls';
import ChartContainer from './components/ChartContainer';
import ResultsPanel from './components/ResultsPanel';
import { fetchAllData, analyzeSMC, runBacktest, runOptimizer, sendTelegramNotification, sendOrderToCoinEx } from './services/smcService';
import { Time } from 'lightweight-charts';

const DEFAULT_SETTINGS: Settings = {
    dataSource: 'binance',
    symbol: 'BTCUSDT.P',
    timeRange: '1M',
    useProxy: false,
    theme: 'dark',
    htfInterval: '4h',
    mtfInterval: '1h',
    ltfInterval: '5m',
    htfSwingLookback: 5,
    ltfChochLookback: 3,
    discountZone: 0.5,
    initialCapital: 10000,
    orderSizePercent: 2,
    rrRatio: 3,
    commissionPercent: 0.1,
    filterByCommission: true,
    slType: 'structure',
    fixedSlValue: 0.5,
    liveUpdateInterval: 30, // in seconds
    telegramEnabled: false,
    telegramToken: '8236486211:AAG3VE9kCsmysgH5tJlI_bPehwWRag4D_T0',
    telegramChatId: '@masaud1363',
    sendOrdersToCoinEx: false,
    coinexAccessId: '44C11C48D9D2441C966D1115DB87690C',
    coinexSecretKey: '98EB3F0BB502D364CD9F9FB4513AD55FF57196C7502F6C63',
    useCoinExTestnet: false,
};

const DEFAULT_OPTIMIZER_SETTINGS: OptimizerSettings = {
    htfSwingLookback: { enabled: false, start: 3, end: 10, step: 1 },
    ltfChochLookback: { enabled: false, start: 2, end: 7, step: 1 },
    discountZone: { enabled: false, start: 0.4, end: 0.7, step: 0.1 },
    rrRatio: { enabled: false, start: 2, end: 5, step: 0.5 },
    targetMetric: 'netProfitPercent',
};


const App: React.FC = () => {
    const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
    const [isLoading, setIsLoading] = useState(true);
    const [chartData, setChartData] = useState<ChartData | null>(null);
    const [analysisResult, setAnalysisResult] = useState<SMCAnalysisResult | null>(null);
    const [backtestResult, setBacktestResult] = useState<BacktestResults | null>(null);
    const [notification, setNotification] = useState<{ message: string, type: 'success' | 'error' } | null>(null);
    
    // Optimizer State
    const [isOptimizing, setIsOptimizing] = useState(false);
    const [optimizerSettings, setOptimizerSettings] = useState<OptimizerSettings>(DEFAULT_OPTIMIZER_SETTINGS);
    const [optimizerResults, setOptimizerResults] = useState<OptimizationResults | null>(null);

    // Replay specific state
    const [isReplayMode, setIsReplayMode] = useState(false);
    const [isWaitingForReplayStart, setIsWaitingForReplayStart] = useState(false);
    const [fullReplayData, setFullReplayData] = useState<ChartData | null>(null);
    const [fullResultsForReplay, setFullResultsForReplay] = useState<{ analysis: SMCAnalysisResult, backtest: BacktestResults } | null>(null);
    const [replayIndex, setReplayIndex] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [replaySpeed, setReplaySpeed] = useState(500);

    // Live Mode State
    const [isLiveMode, setIsLiveMode] = useState(false);
    const [liveResults, setLiveResults] = useState<BacktestResults | null>(null);
    const [initialChartDataForLive, setInitialChartDataForLive] = useState<ChartData | null>(null);

    const [panelHeight, setPanelHeight] = useState(300);

    useEffect(() => {
        if (settings.theme === 'dark') {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    }, [settings.theme]);
    
    useEffect(() => {
        if (notification) {
            const timer = setTimeout(() => setNotification(null), 4000);
            return () => clearTimeout(timer);
        }
    }, [notification]);

    const showNotification = (message: string, type: 'success' | 'error') => {
        setNotification({ message, type });
    };

    const handleSettingsChange = <K extends keyof Settings>(key: K, value: Settings[K]) => {
        setSettings(prev => ({ ...prev, [key]: value }));
    };

    const handleOptimizerSettingsChange = <K extends keyof OptimizerSettings>(key: K, value: OptimizerSettings[K]) => {
        setOptimizerSettings(prev => ({ ...prev, [key]: value }));
    };

    const runAnalysisAndBacktest = useCallback((data: ChartData, currentSettings: Settings) => {
        try {
            const analysis = analyzeSMC(data, currentSettings);
            const backtest = runBacktest(data.ltf, analysis.trades, currentSettings);
            setAnalysisResult(analysis);
            setBacktestResult(backtest);
            setOptimizerResults(null); // Clear optimizer results when a normal backtest is run
            return { analysis, backtest };
        } catch (error) {
            console.error("Error during analysis/backtest:", error);
            showNotification("An error occurred during strategy analysis.", "error");
            return null;
        }
    }, []);

    const handleDataFetch = useCallback(async () => {
        setIsLoading(true);
        setIsReplayMode(false);
        if (isLiveMode) setIsLiveMode(false);

        try {
            const data = await fetchAllData(settings);
            if (!data.ltf.length) {
                showNotification("No data found for the LTF timeframe. Check symbol or date range.", "error");
                setChartData(null);
                setAnalysisResult(null);
                setBacktestResult(null);
            } else {
                 setChartData(data);
                 runAnalysisAndBacktest(data, settings);
            }
        } catch (error) {
            console.error("Error fetching data:", error);
            showNotification("Failed to load chart data. Please check symbol and your connection.", "error");
        } finally {
            setIsLoading(false);
        }
    }, [settings, runAnalysisAndBacktest, isLiveMode]);

    useEffect(() => {
        handleDataFetch();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    
    // Re-run analysis and backtest when relevant settings change, without re-fetching data
    useEffect(() => {
        if (!chartData || isLoading || isReplayMode || isWaitingForReplayStart || isOptimizing || isLiveMode) {
            return;
        }

        // Debounce to avoid re-calculating on every keystroke
        const handler = setTimeout(() => {
            runAnalysisAndBacktest(chartData, settings);
        }, 300);

        return () => {
            clearTimeout(handler);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        settings.htfSwingLookback, settings.ltfChochLookback, settings.discountZone,
        settings.initialCapital, settings.orderSizePercent, settings.rrRatio,
        settings.commissionPercent, settings.filterByCommission, settings.slType,
        settings.fixedSlValue, chartData
    ]);

    // --- Optimizer Logic ---
    const handleRunOptimizer = async () => {
        if (!chartData) {
            showNotification("Please fetch data before running the optimizer.", "error");
            return;
        }
        setIsOptimizing(true);
        setOptimizerResults(null);
        try {
            const results = await runOptimizer(chartData, settings, optimizerSettings);
            setOptimizerResults(results);
            if (results.bestRun) {
                showNotification(`Optimization complete! Best run found with ${results.bestRun.results.netProfitPercent.toFixed(2)}% profit.`, 'success');
            } else {
                showNotification("Optimization finished, but no profitable results found.", "success");
            }
        } catch (error: any) {
            console.error("Optimization failed:", error);
            showNotification(error.message || "An error occurred during optimization.", "error");
        } finally {
            setIsOptimizing(false);
        }
    };
    
    const handleApplyOptimizerSettings = (bestParams: Partial<Settings>) => {
        setSettings(prev => ({...prev, ...bestParams}));
        showNotification("Best settings have been applied.", "success");
    };

    // --- Telegram Logic ---
    const handleTestTelegram = async () => {
        if (!settings.telegramToken || !settings.telegramChatId) {
            showNotification("Please enter Bot Token and Chat ID.", "error");
            return;
        }
        const result = await sendTelegramNotification(
            "✅ Connection successful!",
            settings.telegramToken,
            settings.telegramChatId
        );

        if (result.success) {
            showNotification("Test message sent successfully to Telegram!", "success");
        } else {
            showNotification(`Telegram Error: ${result.description}`, "error");
        }
    };

    // --- CoinEx Test Signal ---
    const handleSendTestSignal = async () => {
        if (!settings.sendOrdersToCoinEx || !settings.coinexAccessId || !settings.coinexSecretKey) {
            showNotification("Please enable CoinEx integration and enter API keys.", "error");
            return;
        }
        if (!chartData || !chartData.ltf || chartData.ltf.length === 0) {
            showNotification("Chart data is not available. Please fetch data first.", "error");
            return;
        }

        const lastCandle = chartData.ltf[chartData.ltf.length - 1];
        const entryPrice = lastCandle.close;

        // Create a fake signal based on the last candle: SL is 1% below, TP is based on RR ratio
        const riskPercent = 0.01; // 1% risk for the test signal
        const stopLoss = entryPrice * (1 - riskPercent);
        const takeProfit = entryPrice + (entryPrice - stopLoss) * settings.rrRatio;

        const fakeSignal: TradeSignal = {
            entryTime: lastCandle.time,
            entryPrice: entryPrice,
            stopLoss: stopLoss,
            takeProfit: takeProfit,
            type: 'Bullish',
        };

        showNotification("Sending test signal to CoinEx...", "success");

        const result = await sendOrderToCoinEx(fakeSignal, settings, settings.initialCapital);

        if (result.success) {
            showNotification(`Test order for ${settings.symbol} sent to CoinEx successfully.`, 'success');
        } else {
            showNotification(`CoinEx Test Order Failed: ${result.description}`, 'error');
        }
    };


    // --- Live Mode Logic ---

    // Effect for Binance WebSocket
    useEffect(() => {
        if (!isLiveMode || settings.dataSource !== 'binance') {
            return;
        }
    
        const isFutures = settings.symbol.toUpperCase().endsWith('.P');
        const streamSymbol = settings.symbol.toLowerCase().replace('.p', '');
        const baseUrl = isFutures ? 'wss://fstream.binance.com/ws' : 'wss://stream.binance.com:9443/ws';
        const wsUrl = `${baseUrl}/${streamSymbol}@kline_${settings.ltfInterval}`;
    
        let ws: WebSocket;
    
        const connect = () => {
            ws = new WebSocket(wsUrl);
    
            ws.onopen = () => {
                console.log('Binance WebSocket connected');
                showNotification('Connected to Binance real-time data stream.', 'success');
            };
    
            ws.onmessage = (event) => {
                const message = JSON.parse(event.data);
                const kline = message.k;
    
                const updatedCandle: Candle = {
                    time: (kline.t / 1000) as Time,
                    open: parseFloat(kline.o),
                    high: parseFloat(kline.h),
                    low: parseFloat(kline.l),
                    close: parseFloat(kline.c),
                };
    
                setChartData(prevData => {
                    if (!prevData) return null;
                    const newLtfData = [...prevData.ltf];
                    if (newLtfData.length > 0 && newLtfData[newLtfData.length - 1].time === updatedCandle.time) {
                        newLtfData[newLtfData.length - 1] = updatedCandle; // Update last candle
                    } else if (newLtfData.length > 0 && updatedCandle.time > newLtfData[newLtfData.length - 1].time) {
                        newLtfData.push(updatedCandle); // Append new candle
                    }
                    // The new central live analysis useEffect will handle the rest
                    return { ...prevData, ltf: newLtfData };
                });
            };
    
            ws.onerror = (error) => {
                console.error('Binance WebSocket error:', error);
                showNotification('Binance live connection error.', 'error');
            };
    
            ws.onclose = () => {
                console.log('Binance WebSocket disconnected');
                if (isLiveMode && settings.dataSource === 'binance') {
                    showNotification('Live data connection lost. Reconnecting...', 'error');
                    setTimeout(connect, 5000); // Simple reconnect logic
                }
            };
        };
    
        connect();
    
        return () => { // Cleanup function
            if (ws) {
                ws.onclose = null; // Prevent reconnect logic from firing on intentional close
                ws.close();
            }
        };
    }, [isLiveMode, settings.dataSource, settings.symbol, settings.ltfInterval]);

    // Effect for polling-based sources (non-Binance)
    useEffect(() => {
        if (!isLiveMode || settings.dataSource === 'binance') {
            return;
        }

        const liveUpdate = async () => {
            try {
                const liveSettings = { ...settings, timeRange: '3d' };
                const data = await fetchAllData(liveSettings);

                if (data.ltf.length) {
                    setChartData(data); // This will trigger the central live analysis useEffect
                }
            } catch (error) {
                console.error("Live update failed:", error);
                showNotification("Live update failed. Stopping live mode.", "error");
                setIsLiveMode(false);
            }
        };

        liveUpdate(); // Run once immediately
        const intervalId = window.setInterval(liveUpdate, settings.liveUpdateInterval * 1000);
        return () => window.clearInterval(intervalId);

    }, [isLiveMode, settings.dataSource, settings.liveUpdateInterval, settings.symbol, settings.timeRange]);

    // Central useEffect for ALL live analysis, signal detection, and notifications
    useEffect(() => {
        if (!isLiveMode || !chartData || !initialChartDataForLive) {
            return;
        }

        // Avoid re-running on the initial snapshot when live mode is first enabled.
        if (chartData === initialChartDataForLive) {
            return;
        }

        const initialAnalysis = analyzeSMC(initialChartDataForLive, settings);
        const lastSignalCount = initialAnalysis.trades.length;

        const newAnalysis = analyzeSMC(chartData, settings);
        const newSignalCount = newAnalysis.trades.length;

        if (newSignalCount > lastSignalCount) {
            const liveSignals = newAnalysis.trades.slice(lastSignalCount);
            const liveStartingEquity = backtestResult?.finalEquity ?? settings.initialCapital;
            const currentLiveResults = runBacktest(chartData.ltf, liveSignals, settings, liveStartingEquity);

            // Check if a new trade has *actually* been executed in the backtest since last check
            const lastLiveTotalTrades = liveResults?.totalTrades ?? 0;
            if (currentLiveResults.totalTrades > lastLiveTotalTrades) {
                const newSignalForNotification = newAnalysis.trades[newSignalCount - 1];
                showNotification(`New ${newSignalForNotification.type} signal detected!`, 'success');

                // Telegram Notification
                if (settings.telegramEnabled && settings.telegramToken && settings.telegramChatId) {
                    const dataSourceName = settings.dataSource.charAt(0).toUpperCase() + settings.dataSource.slice(1);
                    const message = [
                        `#${settings.symbol} | ${dataSourceName} | ${settings.ltfInterval}`,
                        `${newSignalForNotification.type === 'Bullish' ? 'BUY' : 'SELL'}`,
                        `Entry: ${newSignalForNotification.entryPrice.toFixed(4)}`,
                        `SL: ${newSignalForNotification.stopLoss.toFixed(4)}`,
                        `TP: ${newSignalForNotification.takeProfit.toFixed(4)}`
                    ].join('\n');
                    sendTelegramNotification(message, settings.telegramToken, settings.telegramChatId, false)
                        .then(result => {
                            if (!result.success) showNotification(`Telegram failed: ${result.description}`, 'error');
                        });
                }

                // CoinEx Order
                if (settings.sendOrdersToCoinEx && settings.dataSource === 'coinex') {
                    const currentEquity = currentLiveResults.finalEquity || settings.initialCapital;
                    sendOrderToCoinEx(newSignalForNotification, settings, currentEquity)
                        .then(result => {
                            if (result.success) showNotification(`Order for ${settings.symbol} sent to CoinEx.`, 'success');
                            else showNotification(`CoinEx Order Failed: ${result.description}`, 'error');
                        });
                }
            }
            
            // Update the live results state
            setLiveResults(currentLiveResults);
        }

    }, [isLiveMode, chartData, initialChartDataForLive, settings, backtestResult, liveResults]);


    const handleToggleLiveMode = useCallback(() => {
        if (isLiveMode) {
            setIsLiveMode(false);
            setLiveResults(null);
            setInitialChartDataForLive(null);
            showNotification("Live mode stopped.", "success");
        } else {
            if (!chartData) {
                showNotification("Please run an initial backtest before starting live mode.", "error");
                return;
            }
            setIsLiveMode(true);
            setInitialChartDataForLive(chartData);
            setLiveResults({ // Initialize live results panel
                trades: [],
                maxDrawdown: 0,
                maxDrawdownAmount: 0,
                netProfitPercent: 0,
                winRate: 0,
                profitFactor: 0,
                finalEquity: backtestResult?.finalEquity ?? settings.initialCapital,
                totalTrades: 0,
            });
            showNotification(`Live mode started.`, "success");
        }
    }, [isLiveMode, chartData, backtestResult, settings.initialCapital]);


    // --- Replay Mode Logic ---

    const handleStartReplay = () => {
        if (!chartData || !analysisResult || !backtestResult) {
            showNotification("Run a backtest before starting replay.", "error");
            return;
        }
        if (isLiveMode) setIsLiveMode(false);
        setFullReplayData(chartData);
        setFullResultsForReplay({ analysis: analysisResult, backtest: backtestResult });
        setIsWaitingForReplayStart(true);
        setIsReplayMode(false);
        setIsPlaying(false);
        setAnalysisResult(null);
        setBacktestResult(null);
        setChartData(chartData); // Keep showing the full chart while waiting for click
        showNotification("Click on the chart to select a starting point for replay.", "success");
    };
    
    const handleReplayStartClick = useCallback((time: Time) => {
        setIsWaitingForReplayStart(false);
        if (!fullReplayData) return;
        
        const startIndex = fullReplayData.ltf.findIndex(c => c.time >= time);
        const buffer = 10;
        const finalStartIndex = Math.max(startIndex, buffer);

        if (finalStartIndex > -1 && finalStartIndex < fullReplayData.ltf.length) {
            setReplayIndex(finalStartIndex);
            setIsReplayMode(true);
        } else {
            showNotification("Invalid start point. Please select a point earlier in the chart.", "error");
            if (fullResultsForReplay) {
                setAnalysisResult(fullResultsForReplay.analysis);
                setBacktestResult(fullResultsForReplay.backtest);
            }
        }
    }, [fullReplayData, fullResultsForReplay]);
    
    const exitReplay = () => {
        setIsReplayMode(false);
        setIsPlaying(false);
        if (fullReplayData && fullResultsForReplay) {
            setChartData(fullReplayData);
            setAnalysisResult(fullResultsForReplay.analysis);
            setBacktestResult(fullResultsForReplay.backtest);
        }
        setFullReplayData(null);
        setFullResultsForReplay(null);
        setReplayIndex(0);
    };

    const handleNextCandle = useCallback(() => {
        if (fullReplayData && replayIndex < fullReplayData.ltf.length - 1) {
            setReplayIndex(prev => prev + 1);
        } else {
            setIsPlaying(false);
            if(fullReplayData && fullResultsForReplay) { // Ensure final state is shown
                setChartData(fullReplayData);
                setAnalysisResult(fullResultsForReplay.analysis);
                setBacktestResult(fullResultsForReplay.backtest);
                showNotification("Replay finished.", "success");
            }
        }
    }, [fullReplayData, replayIndex, fullResultsForReplay]);

    const togglePlayPause = () => setIsPlaying(prev => !prev);
    const handleSpeedChange = (speed: number) => setReplaySpeed(2050 - speed);
    
    useEffect(() => {
        if (isPlaying && isReplayMode) {
            const interval = window.setInterval(() => handleNextCandle(), replaySpeed);
            return () => window.clearInterval(interval);
        }
    }, [isPlaying, isReplayMode, replaySpeed, handleNextCandle]);

    useEffect(() => {
        if (isReplayMode && fullReplayData && fullResultsForReplay) {
            const currentCandle = fullReplayData.ltf[replayIndex];
            if (!currentCandle) return;
            
            const currentLtfTime = currentCandle.time;

            const slicedData: ChartData = {
                ltf: fullReplayData.ltf.slice(0, replayIndex + 1),
                mtf: fullReplayData.mtf.filter(c => c.time <= currentLtfTime),
                htf: fullReplayData.htf.filter(c => c.time <= currentLtfTime),
            };
            setChartData(slicedData);

            const visibleDrawings = fullResultsForReplay.analysis.drawings.filter(d => {
                const drawingTime = d.type === 'POI' ? d.data.startTime : d.data.time;
                return (drawingTime as number) <= (currentLtfTime as number);
            });

            const visibleTrades = fullResultsForReplay.backtest.trades
                .filter(trade => (trade.signalTime as number) <= (currentLtfTime as number))
                .map((trade): ExecutedTrade => {
                    const newTrade: ExecutedTrade = { ...trade };
                    // If the entry time is in the future, the trade hasn't started yet.
                    if (newTrade.entryTime && (newTrade.entryTime as number) > (currentLtfTime as number)) {
                        newTrade.entryTime = null;
                        newTrade.exitTime = null;
                        newTrade.exitPrice = null;
                        newTrade.outcome = 'Open';
                        newTrade.pnl = 0;
                        newTrade.returnOnEquityPercent = 0;
                    } 
                    // If the exit time is in the future, the trade is open but not completed.
                    else if (newTrade.exitTime && (newTrade.exitTime as number) > (currentLtfTime as number)) {
                        newTrade.exitTime = null;
                        newTrade.exitPrice = null;
                        newTrade.outcome = 'Open';
                        newTrade.pnl = 0;
                        newTrade.returnOnEquityPercent = 0;
                    }
                    // Otherwise, the trade is shown as is (either completed or was already open).
                    return newTrade;
                });
            
            setAnalysisResult({ 
                trades: fullResultsForReplay.analysis.trades,
                drawings: visibleDrawings 
            });
            
            setBacktestResult({
                ...fullResultsForReplay.backtest,
                trades: visibleTrades,
            });
        }
    }, [isReplayMode, replayIndex, fullReplayData, fullResultsForReplay]);

    const isReplayActive = isReplayMode || isWaitingForReplayStart;
    const showLoader = isLoading || (isOptimizing && !isLiveMode && !isReplayActive);

    return (
        <div className="h-screen w-screen flex flex-col font-sans">
            <Controls
                settings={settings}
                optimizerSettings={optimizerSettings}
                onSettingsChange={handleSettingsChange}
                onOptimizerSettingsChange={handleOptimizerSettingsChange}
                onRun={handleDataFetch}
                onStartReplay={handleStartReplay}
                onToggleLiveMode={handleToggleLiveMode}
                onRunOptimizer={handleRunOptimizer}
                onTestTelegram={handleTestTelegram}
                onSendTestSignal={handleSendTestSignal}
                isLoading={isLoading}
                isReplayActive={isReplayActive}
                isLiveMode={isLiveMode}
                isOptimizing={isOptimizing}
            />

            <main className="flex-grow flex flex-col overflow-hidden">
                <div className="flex-grow relative">
                    {showLoader && (
                        <div className="absolute inset-0 bg-gray-800 bg-opacity-50 flex items-center justify-center z-30">
                            <div className="w-16 h-16 border-4 border-t-primary border-gray-200 rounded-full animate-spin"></div>
                            <span className="ml-4 text-white font-bold">{isOptimizing ? 'Optimizing...' : 'Loading...'}</span>
                        </div>
                    )}
                    <ChartContainer
                        settings={settings}
                        candleData={chartData?.ltf || []}
                        trades={backtestResult?.trades || []}
                        drawings={analysisResult?.drawings || []}
                        onReplayStartClick={handleReplayStartClick}
                        isReplayMode={isReplayMode}
                        isWaitingForReplayStart={isWaitingForReplayStart}
                        isPlaying={isPlaying}
                        replaySpeed={replaySpeed}
                        onPlayPause={togglePlayPause}
                        onNext={handleNextCandle}
                        onExitReplay={exitReplay}
                        onSpeedChange={handleSpeedChange}
                    />
                </div>
                
                <div style={{ height: `${panelHeight}px` }}>
                    <ResultsPanel 
                        results={isLiveMode ? liveResults : backtestResult} 
                        optimizerResults={optimizerResults}
                        settings={settings} 
                        onHeightChange={setPanelHeight} 
                        onApplySettings={handleApplyOptimizerSettings}
                        isOptimizing={isOptimizing}
                    />
                </div>
            </main>
            
            {notification && (
                 <div className={`fixed bottom-5 left-1/2 -translate-x-1/2 px-6 py-3 rounded-lg text-white text-sm z-50 ${notification.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}>
                    {notification.message}
                </div>
            )}
        </div>
    );
};

export default App;
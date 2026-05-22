'use client';

import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Play,
  Pause,
  Settings,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Activity,
  Wallet,
  Layers,
  History,
  AlertTriangle,
  ExternalLink,
  Shield,
  Info
} from 'lucide-react';

interface GatewaysConfig {
  rpc_url: string;
  binance_ws_url: string;
}

interface TokensConfig {
  target_asset_address: string;
  stable_asset_address: string;
  dex_router_address: string;
}

interface RiskManagementConfig {
  min_gas_eth_buffer: number;
  max_drawdown_percent: number;
  lookback_price_ticks: number;
}

interface GridStrategyConfig {
  grid_step_percent: number;
  base_order_amount_usdc: number;
  max_grid_levels: number;
}

interface AppConfig {
  simulation: boolean;
  gateways: GatewaysConfig;
  tokens: TokensConfig;
  risk_management: RiskManagementConfig;
  grid_strategy: GridStrategyConfig;
}

interface GridLevel {
  levelIndex: number;
  buyPrice: number;
  buyAmountUsdc: number;
  buyAmountWbtc: number;
  buyTxHash: string;
  tpPrice: number;
  status: 'OPEN' | 'CLOSED';
}

interface TradeHistory {
  id: string;
  timestamp: string;
  type: 'BUY' | 'SELL';
  levelIndex: number;
  price: number;
  amountUsdc: number;
  amountWbtc: number;
  txHash: string;
  status: 'SUCCESS' | 'FAILED';
  error?: string;
}

interface BotState {
  status: 'RUNNING' | 'PAUSED' | 'FROZEN_GAS' | 'FROZEN_DRAWDOWN' | 'FROZEN_GRID_CAP';
  pending_lock: boolean;
  highest_total_balance_usdc: number;
  simulated_balances: {
    usdc: number;
    wbtc: number;
    eth: number;
  };
  active_levels: GridLevel[];
  history: TradeHistory[];
  last_updated: string;
}

// Đọc URL backend từ biến môi trường, fallback về localhost khi dev
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:4000';

export default function Home() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  // Trạng thái dữ liệu nhận được từ Backend
  const [currentPrice, setCurrentPrice] = useState<number>(0);
  const [fairPrice, setFairPrice] = useState<number>(0);
  const [btcSma200, setBtcSma200] = useState<number>(0);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [state, setState] = useState<BotState | null>(null);

  // Trạng thái chỉnh sửa cấu hình
  const [showConfig, setShowConfig] = useState(false);
  const [formData, setFormData] = useState<AppConfig | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [toggleLoading, setToggleLoading] = useState(false);

  // Dùng ref để track showConfig trong effect mà không trigger reconnect socket
  const showConfigRef = useRef(showConfig);
  useEffect(() => {
    showConfigRef.current = showConfig;
  }, [showConfig]);

  useEffect(() => {
    // Kết nối tới Backend NestJS thông qua Socket.IO
    const newSocket = io(BACKEND_URL);
    setSocket(newSocket);

    newSocket.on('connect', () => {
      setConnected(true);
      console.log('Đã kết nối Socket.IO tới NestJS backend');
    });

    newSocket.on('disconnect', () => {
      setConnected(false);
    });

    // Lắng nghe sự kiện cập nhật trạng thái thời gian thực
    newSocket.on('bot_state', (data: any) => {
      setCurrentPrice(data.currentPrice);
      setFairPrice(data.fairPrice);
      setBtcSma200(data.btcSma200);
      setConfig(data.config);
      setState(data.state);

      // Đồng bộ vào form chỉnh sửa nếu ĐANG không mở form config
      // Dùng ref thay vì đưa showConfig vào deps để tránh reconnect socket
      if (!showConfigRef.current) {
        setFormData(data.config);
      }
    });

    return () => {
      newSocket.disconnect();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Điều khiển Tắt/Bật Bot
  const handleToggleBot = async () => {
    if (!state) return;
    setToggleLoading(true);
    try {
      const nextRunState = state.status === 'PAUSED' ? true : false;
      const res = await fetch(`${BACKEND_URL}/api/trading/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run: nextRunState }),
      });
      const data = await res.json();
      setState(data.state);
    } catch (err) {
      console.error('Lỗi khi bật/tắt bot:', err);
    } finally {
      setToggleLoading(false);
    }
  };

  // Reset trạng thái bot
  const handleResetBot = async () => {
    if (!confirm('Bạn có chắc chắn muốn reset toàn bộ trạng thái bot? Hành động này sẽ xoá lịch sử lệnh, đóng các mức lưới và hoàn trả số dư giả lập về mặc định.')) {
      return;
    }
    setResetLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/trading/reset`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        setState(data.state);
      }
    } catch (err) {
      console.error('Lỗi khi reset bot:', err);
    } finally {
      setResetLoading(false);
    }
  };

  // Cập nhật cấu hình lên server
  const handleConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData) return;
    setSaveLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/trading/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (data.success) {
        setConfig(data.config);
        setShowConfig(false);
      }
    } catch (err) {
      console.error('Lỗi khi cập nhật cấu hình:', err);
    } finally {
      setSaveLoading(false);
    }
  };

  // Thay đổi trường cấu hình
  const handleNestedConfigChange = (
    section: 'gateways' | 'tokens' | 'risk_management' | 'grid_strategy',
    key: string,
    value: string | number
  ) => {
    if (!formData) return;
    setFormData({
      ...formData,
      [section]: {
        ...formData[section],
        [key]: value
      }
    });
  };

  // Tính toán tổng tài sản USDC ước tính
  const totalAssets = state && currentPrice
    ? state.simulated_balances.usdc + (state.simulated_balances.wbtc * currentPrice)
    : 0;

  // Tính drawdown hiện tại
  const drawdown = state && state.highest_total_balance_usdc > 0
    ? ((state.highest_total_balance_usdc - totalAssets) / state.highest_total_balance_usdc) * 100
    : 0;

  // Render trạng thái badge của bot
  const renderStatusBadge = () => {
    if (!state) return <span className="badge badge-paused">LOADING</span>;
    switch (state.status) {
      case 'RUNNING':
        return <span className="badge badge-running"><Activity size={14} /> HOẠT ĐỘNG</span>;
      case 'PAUSED':
        return <span className="badge badge-paused"><Pause size={14} /> ĐÃ DỪNG</span>;
      case 'FROZEN_GAS':
        return <span className="badge badge-frozen"><AlertTriangle size={14} /> CHẶN GAS</span>;
      case 'FROZEN_DRAWDOWN':
        return <span className="badge badge-frozen"><AlertTriangle size={14} /> CHẶN DRAWDOWN</span>;
      case 'FROZEN_GRID_CAP':
        return <span className="badge badge-warning"><Shield size={14} /> KỊCH TRẦN LƯỚI</span>;
      default:
        return <span className="badge badge-paused">{state.status}</span>;
    }
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '30px 20px' }}>

      {/* HEADER SECTION */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px', flexWrap: 'wrap', gap: '20px' }}>
        <div>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800, background: 'linear-gradient(135deg, #00f2fe, #4facfe)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', marginBottom: '6px' }}>
            ANTIGRAVITY NO-CANDLE GRID BOT
          </h1>
          <p style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: connected ? 'var(--color-neon-green)' : 'var(--color-neon-red)' }}></span>
            {connected ? 'Kết nối thời gian thực ổn định (Port 4000)' : 'Mất kết nối với backend server...'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {renderStatusBadge()}

          <button
            id="btn-toggle-bot"
            className={`btn ${state?.status === 'RUNNING' ? 'btn-danger' : 'btn-success'}`}
            onClick={handleToggleBot}
            disabled={toggleLoading}
          >
            {state?.status === 'RUNNING' ? (
              <>
                <Pause size={16} /> Dừng Bot
              </>
            ) : (
              <>
                <Play size={16} /> Bật Hoạt Động
              </>
            )}
          </button>

          <button
            id="btn-settings-toggle"
            className="btn btn-secondary"
            onClick={() => setShowConfig(!showConfig)}
          >
            <Settings size={16} /> {showConfig ? 'Xem Dashboard' : 'Cấu hình'}
          </button>
        </div>
      </header>

      {/* WARNING / LOCK STATES */}
      {state?.pending_lock && (
        <div className="glass-panel" style={{ borderColor: 'var(--color-neon-yellow)', background: 'rgba(245, 158, 11, 0.05)', marginBottom: '24px', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '14px', borderRadius: '12px' }}>
          <AlertTriangle className="text-neon-yellow" style={{ animation: 'pulse 1s infinite' }} />
          <div>
            <h4 style={{ color: 'var(--color-neon-yellow)', fontWeight: 700 }}>PNDING SWAP LOCK KÍCH HOẠT</h4>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Đang thực hiện lệnh Swap On-chain. Mọi tín hiệu mua mới đều bị khoá để bảo vệ ví khỏi việc nổ lệnh kép.
            </p>
          </div>
        </div>
      )}

      {/* DASHBOARD VIEW */}
      {!showConfig ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>

          {/* COLUMN 1: LIVE MATRICES & VALUATION */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* PRICE CARD */}
            <div className="glass-panel" style={{ position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: '10px', right: '10px', opacity: 0.1 }}>
                <Activity size={100} className="text-neon-blue" />
              </div>
              <h3 style={{ fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Activity size={16} className="text-neon-blue" /> Giá Bitcoin Thời Gian Thực (WebSocket)
              </h3>
              <div style={{ fontSize: '3rem', fontWeight: 800, fontFamily: 'var(--font-mono)', lineHeight: 1.1, marginBottom: '12px' }} className="text-neon-blue">
                ${currentPrice ? currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Giá mượt (SMA 20 Ticks)</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                    ${fairPrice ? fairPrice.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>SMA 200 Ngày (Binance API)</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 600, fontFamily: 'var(--font-mono)', color: currentPrice <= btcSma200 ? 'var(--color-neon-green)' : 'var(--color-neon-red)' }}>
                    ${btcSma200 ? btcSma200.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
                  </div>
                </div>
              </div>

              {/* L1 Safety Filter Banner */}
              <div style={{ marginTop: '20px', padding: '12px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', background: currentPrice <= btcSma200 ? 'rgba(0, 255, 87, 0.05)' : 'rgba(255, 0, 127, 0.05)', border: `1px solid ${currentPrice <= btcSma200 ? 'rgba(0, 255, 87, 0.15)' : 'rgba(255, 0, 127, 0.15)'}` }}>
                <Info size={16} className={currentPrice <= btcSma200 ? 'text-neon-green' : 'text-neon-red'} />
                <span>
                  Tầng lọc SMA200: {currentPrice <= btcSma200
                    ? 'Đủ điều kiện rải lưới mua (Giá <= SMA200)'
                    : 'KHÔNG cho phép mua mới (Giá > SMA200 - Tránh đu đỉnh)'
                  }
                </span>
              </div>
            </div>

            {/* WALLET & RISK PROTECTION CARD */}
            <div className="glass-panel">
              <h3 style={{ fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Wallet size={16} className="text-neon-purple" /> Số Dư Tài Sản & Quản Trị Rủi Ro
              </h3>

              {/* Balances */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Ví USDC (Thanh khoản chính)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }} className="text-neon-blue">
                    {state ? state.simulated_balances.usdc.toFixed(2) : '0.00'} USDC
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Ví WBTC (Tích luỹ lưới)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    {state ? state.simulated_balances.wbtc.toFixed(6) : '0.000000'} WBTC
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Gas ETH (Mạng Base L2)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: state && state.simulated_balances.eth < (config?.risk_management.min_gas_eth_buffer ?? 0.005) ? 'var(--color-neon-red)' : 'var(--color-neon-green)' }}>
                    {state ? state.simulated_balances.eth.toFixed(4) : '0.0000'} ETH
                  </span>
                </div>
              </div>

              {/* Total valuation & Drawdown */}
              <div style={{ padding: '16px', background: 'rgba(0,0,0,0.2)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Tổng tài sản định giá (USD):</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>${totalAssets.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Đỉnh tài sản thiết lập:</span>
                  <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                    ${state ? state.highest_total_balance_usdc.toFixed(2) : '0.00'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Drawdown sụt giảm:</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: drawdown >= (config?.risk_management.max_drawdown_percent ?? 0.1) * 100 ? 'var(--color-neon-red)' : 'var(--color-neon-yellow)' }}>
                    {drawdown.toFixed(2)}% / {(config ? config.risk_management.max_drawdown_percent * 100 : 10).toFixed(0)}%
                  </span>
                </div>
              </div>
            </div>

          </div>

          {/* COLUMN 2: GRID MONITOR & POSITION VISUALIZER */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', gridColumn: 'span 2' }}>

            {/* ACTIVE GRID LEVELS */}
            <div className="glass-panel" style={{ flexGrow: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h3 style={{ fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={16} className="text-neon-green" /> Thiết Lập Lưới Trading
                </h3>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  Bước lưới: {config ? (config.grid_strategy.grid_step_percent * 100).toFixed(4) : '0.00'}%
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {config && Array.from({ length: config.grid_strategy.max_grid_levels }).map((_, idx) => {
                  const levelNum = idx + 1;
                  // Tính giá mua cho tầng i
                  const targetBuyPrice = fairPrice * (1 - (config.grid_strategy.grid_step_percent * levelNum));
                  const targetTpPrice = targetBuyPrice * (1 + config.grid_strategy.grid_step_percent);

                  // Tìm xem tầng này có lệnh nào đang OPEN không
                  const activeLevel = state?.active_levels.find(l => l.levelIndex === levelNum);
                  const isOpen = !!activeLevel;

                  return (
                    <div
                      key={levelNum}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '12px 18px',
                        background: isOpen ? 'rgba(0, 255, 87, 0.04)' : 'rgba(0, 0, 0, 0.15)',
                        border: `1px solid ${isOpen ? 'rgba(0, 255, 87, 0.2)' : 'var(--border-color)'}`,
                        borderRadius: '10px',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: isOpen ? 'var(--color-neon-green)' : 'rgba(255,255,255,0.05)',
                          color: isOpen ? '#060814' : 'var(--text-secondary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          fontFamily: 'var(--font-mono)'
                        }}>
                          {levelNum}
                        </div>
                        <div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mốc mua vào dự kiến</div>
                          <div style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                            ${targetBuyPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>

                      {/* Phân tách trạng thái */}
                      {isOpen ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '30px', textAlign: 'right' }}>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mức chốt lời (TP)</div>
                            <div style={{ fontWeight: 600, color: 'var(--color-neon-green)', fontFamily: 'var(--font-mono)' }}>
                              ${activeLevel.tpPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Đã ôm</div>
                            <div style={{ fontWeight: 600, color: 'var(--color-neon-blue)', fontFamily: 'var(--font-mono)' }}>
                              {activeLevel.buyAmountWbtc.toFixed(6)} WBTC
                            </div>
                          </div>
                          <span className="badge badge-running" style={{ fontSize: '0.7rem' }}>OPEN</span>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '30px', textAlign: 'right' }}>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mục tiêu chốt lời nếu khớp</div>
                            <div style={{ fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              ${targetTpPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                          <span className="badge" style={{ background: 'rgba(255,255,255,0.02)', color: 'var(--text-muted)', border: '1px solid var(--border-color)', fontSize: '0.7rem' }}>SẴN SÀNG</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

          </div>

        </div>
      ) : (
        /* CONFIGURATION SETTINGS PANEL */
        <div className="glass-panel">
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '24px', color: 'var(--color-neon-blue)', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
            BẢNG ĐIỀU CHỈNH CẤU HÌNH HỆ THỐNG
          </h2>

          <form onSubmit={handleConfigSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px', marginBottom: '30px' }}>

              {/* Tùy chọn hệ thống */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>1. Tùy chọn Hệ thống</h3>

                <div>
                  <label className="form-label">Simulation Mode (Chạy mô phỏng không mất tiền)</label>
                  <select
                    id="select-simulation"
                    className="form-input"
                    value={formData?.simulation ? 'true' : 'false'}
                    onChange={(e) => setFormData(prev => prev ? { ...prev, simulation: e.target.value === 'true' } : null)}
                  >
                    <option value="true">BẬT (Mô phỏng - Khuyên dùng khi test)</option>
                    <option value="false">TẮT (Chạy trên Base mainnet thật - Rủi ro cao!)</option>
                  </select>
                </div>

                <div>
                  <label className="form-label">Base RPC Url</label>
                  <input
                    id="input-rpc-url"
                    type="text"
                    className="form-input"
                    value={formData?.gateways.rpc_url || ''}
                    onChange={(e) => handleNestedConfigChange('gateways', 'rpc_url', e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label">Binance WebSocket Stream Url</label>
                  <input
                    id="input-binance-ws"
                    type="text"
                    className="form-input"
                    value={formData?.gateways.binance_ws_url || ''}
                    onChange={(e) => handleNestedConfigChange('gateways', 'binance_ws_url', e.target.value)}
                  />
                </div>
              </div>

              {/* Thông số lưới */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>2. Chiến lược lưới (Grid Strategy)</h3>

                <div>
                  <label className="form-label">Bước lưới % (Grid Step Percent - ví dụ 0.0025 = 0.25%)</label>
                  <input
                    id="input-grid-step"
                    type="number"
                    step="0.0001"
                    className="form-input"
                    value={formData?.grid_strategy.grid_step_percent || 0}
                    onChange={(e) => handleNestedConfigChange('grid_strategy', 'grid_step_percent', parseFloat(e.target.value))}
                  />
                </div>

                <div>
                  <label className="form-label">Số tiền đi mỗi lệnh tầng lưới (USDC)</label>
                  <input
                    id="input-order-amount"
                    type="number"
                    className="form-input"
                    value={formData?.grid_strategy.base_order_amount_usdc || 0}
                    onChange={(e) => handleNestedConfigChange('grid_strategy', 'base_order_amount_usdc', parseFloat(e.target.value))}
                  />
                </div>

                <div>
                  <label className="form-label">Tổng số tầng lưới tối đa cho phép rải (Max Levels)</label>
                  <input
                    id="input-max-levels"
                    type="number"
                    className="form-input"
                    value={formData?.grid_strategy.max_grid_levels || 0}
                    onChange={(e) => handleNestedConfigChange('grid_strategy', 'max_grid_levels', parseInt(e.target.value))}
                  />
                </div>
              </div>

              {/* Quản lý rủi ro */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>3. Quản trị Rủi ro & Token</h3>

                <div>
                  <label className="form-label">Mốc ETH Gas tối thiểu (Dưới mốc bot tự dừng - ví dụ 0.005)</label>
                  <input
                    id="input-gas-buffer"
                    type="number"
                    step="0.0001"
                    className="form-input"
                    value={formData?.risk_management.min_gas_eth_buffer || 0}
                    onChange={(e) => handleNestedConfigChange('risk_management', 'min_gas_eth_buffer', parseFloat(e.target.value))}
                  />
                </div>

                <div>
                  <label className="form-label">Mức sụt giảm tối đa drawdown % (Ví dụ 0.10 = 10%)</label>
                  <input
                    id="input-max-drawdown"
                    type="number"
                    step="0.01"
                    className="form-input"
                    value={formData?.risk_management.max_drawdown_percent || 0}
                    onChange={(e) => handleNestedConfigChange('risk_management', 'max_drawdown_percent', parseFloat(e.target.value))}
                  />
                </div>

                <div>
                  <label className="form-label">Địa chỉ Router DEX (Base L2)</label>
                  <input
                    id="input-dex-router"
                    type="text"
                    className="form-input"
                    value={formData?.tokens.dex_router_address || ''}
                    onChange={(e) => handleNestedConfigChange('tokens', 'dex_router_address', e.target.value)}
                  />
                </div>
              </div>

            </div>

            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                id="btn-reset-state"
                type="button"
                className="btn btn-danger"
                onClick={handleResetBot}
                disabled={resetLoading}
              >
                <RefreshCw size={16} /> Reset Bot State
              </button>

              <div style={{ display: 'flex', gap: '12px' }}>
                <button
                  id="btn-config-cancel"
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFormData(config);
                    setShowConfig(false);
                  }}
                >
                  Huỷ bỏ
                </button>
                <button
                  id="btn-config-submit"
                  type="submit"
                  className="btn btn-primary"
                  disabled={saveLoading}
                >
                  Lưu cấu hình mới
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* FOOTER & LIVE LOGS SECTION */}
      <section className="glass-panel" style={{ marginTop: '24px' }}>
        <h3 style={{ fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <History size={16} className="text-neon-blue" /> Lịch sử giao dịch & Sự kiện thực thời (Giao dịch On-chain L2)
        </h3>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                <th style={{ padding: '12px 8px' }}>Thời gian</th>
                <th style={{ padding: '12px 8px' }}>Tầng</th>
                <th style={{ padding: '12px 8px' }}>Loại Lệnh</th>
                <th style={{ padding: '12px 8px' }}>Giá Giao Dịch</th>
                <th style={{ padding: '12px 8px' }}>Giá trị USDC</th>
                <th style={{ padding: '12px 8px' }}>Số lượng WBTC</th>
                <th style={{ padding: '12px 8px' }}>Trạng thái</th>
                <th style={{ padding: '12px 8px' }}>Mạng BaseScan</th>
              </tr>
            </thead>
            <tbody>
              {state && state.history.length > 0 ? (
                state.history.map((log) => (
                  <tr
                    key={log.id}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.03)',
                      fontSize: '0.9rem',
                      transition: 'background 0.2s',
                    }}
                    className="hover:bg-white/[0.02]"
                  >
                    <td style={{ padding: '12px 8px', color: 'var(--text-secondary)' }}>
                      {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                    </td>
                    <td style={{ padding: '12px 8px', fontWeight: 600 }}>
                      Tầng {log.levelIndex}
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        color: log.type === 'BUY' ? 'var(--color-neon-green)' : 'var(--color-neon-red)',
                        fontWeight: 700
                      }}>
                        {log.type === 'BUY' ? <TrendingDown size={14} /> : <TrendingUp size={14} />}
                        {log.type === 'BUY' ? 'MUA (Swap In)' : 'BÁN (TP Out)'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 8px', fontFamily: 'var(--font-mono)' }}>
                      ${log.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: '12px 8px', fontFamily: 'var(--font-mono)' }}>
                      ${log.amountUsdc.toFixed(2)}
                    </td>
                    <td style={{ padding: '12px 8px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                      {log.amountWbtc.toFixed(6)} WBTC
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <span className={`badge ${log.status === 'SUCCESS' ? 'badge-running' : 'badge-frozen'}`} style={{ fontSize: '0.65rem', animation: 'none', boxShadow: 'none' }}>
                        {log.status}
                      </span>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      {log.txHash ? (
                        <a
                          href={`https://basescan.org/tx/${log.txHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: 'var(--color-neon-blue)', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                        >
                          Xem L2 <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Mô phỏng</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Chưa có lịch sử giao dịch nào được thực hiện. Bật bot để quét tín hiệu lưới!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

    </div>
  );
}

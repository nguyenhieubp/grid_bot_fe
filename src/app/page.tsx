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
  Info,
  LayoutDashboard,
  Link,
  BarChart3
} from 'lucide-react';

declare global {
  interface Window {
    ethereum?: any;
  }
}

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

interface TelegramConfig {
  bot_token: string;
  chat_id: string;
}

interface Web3Config {
  private_key: string;
  swap_slippage_tolerance: number;
  simulation_delay_ms: number;
}

interface BinanceApiConfig {
  binance_klines_url: string;
  sma200_symbol: string;
  sma200_interval: string;
  sma200_limit: number;
  sma200_cache_ttl_ms: number;
  sma200_fallback_price: number;
}

interface AppConfig {
  simulation: boolean;
  gateways: GatewaysConfig;
  tokens: TokensConfig;
  risk_management: RiskManagementConfig;
  grid_strategy: GridStrategyConfig;
  telegram: TelegramConfig;
  web3: Web3Config;
  binance_api: BinanceApiConfig;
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

// ============================================================
// PRESET: Network + Trading Pair configurations
// ============================================================
const NETWORK_PRESETS = [
  {
    key: 'base',
    name: 'Base Mainnet (L2)',
    icon: '🔵',
    chainId: 8453,
    rpc_url: 'https://mainnet.base.org',
    explorerUrl: 'https://basescan.org',
    description: 'Coinbase L2 — phí Gas rất rẻ (~$0.001)',
    pairs: [
      {
        key: 'base_usdc_wbtc',
        label: 'USDC → WBTC',
        description: 'Mua Bitcoin bằng USDC',
        stableSymbol: 'USDC', targetSymbol: 'WBTC',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        target_asset_address: '0x1ceA84203673764244E05693e42E6Ace62bE9BA5',
        dex_router_address: '0x2626664c2603336E57B271c5C0b26F421741e481',
        dexName: 'Uniswap V3',
      },
      {
        key: 'base_usdc_cbbtc',
        label: 'USDC → cbBTC',
        description: 'Coinbase BTC (native trên Base)',
        stableSymbol: 'USDC', targetSymbol: 'cbBTC',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        target_asset_address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',
        dex_router_address: '0x2626664c2603336E57B271c5C0b26F421741e481',
        dexName: 'Uniswap V3',
      },
      {
        key: 'base_usdc_weth',
        label: 'USDC → WETH',
        description: 'Mua Ethereum bằng USDC',
        stableSymbol: 'USDC', targetSymbol: 'WETH',
        binanceSymbol: 'ETHUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/ethusdt@ticker',
        stable_asset_address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        target_asset_address: '0x4200000000000000000000000000000000000006',
        dex_router_address: '0x2626664c2603336E57B271c5C0b26F421741e481',
        dexName: 'Uniswap V3',
      },
    ],
  },
  {
    key: 'arbitrum',
    name: 'Arbitrum One (L2)',
    icon: '🔷',
    chainId: 42161,
    rpc_url: 'https://arb1.arbitrum.io/rpc',
    explorerUrl: 'https://arbiscan.io',
    description: 'Offchain Labs L2 — phí rất rẻ, thanh khoản cao',
    pairs: [
      {
        key: 'arb_usdc_wbtc',
        label: 'USDC → WBTC',
        description: 'Mua Bitcoin bằng USDC native',
        stableSymbol: 'USDC', targetSymbol: 'WBTC',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        target_asset_address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
      {
        key: 'arb_usdc_weth',
        label: 'USDC → WETH',
        description: 'Mua Ethereum bằng USDC',
        stableSymbol: 'USDC', targetSymbol: 'WETH',
        binanceSymbol: 'ETHUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/ethusdt@ticker',
        stable_asset_address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        target_asset_address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
    ],
  },
  {
    key: 'ethereum',
    name: 'Ethereum Mainnet (L1)',
    icon: '⬡',
    chainId: 1,
    rpc_url: 'https://ethereum.publicnode.com',
    explorerUrl: 'https://etherscan.io',
    description: 'Mạng gốc — bảo mật tối đa, phí Gas cao hơn',
    pairs: [
      {
        key: 'eth_usdc_wbtc',
        label: 'USDC → WBTC',
        description: 'Mua Bitcoin bằng USDC trên Ethereum',
        stableSymbol: 'USDC', targetSymbol: 'WBTC',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        target_asset_address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
      {
        key: 'eth_usdc_weth',
        label: 'USDC → WETH',
        description: 'Mua Ethereum bằng USDC trên mainnet',
        stableSymbol: 'USDC', targetSymbol: 'WETH',
        binanceSymbol: 'ETHUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/ethusdt@ticker',
        stable_asset_address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        target_asset_address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
    ],
  },
  {
    key: 'optimism',
    name: 'Optimism (L2)',
    icon: '🔴',
    chainId: 10,
    rpc_url: 'https://mainnet.optimism.io',
    explorerUrl: 'https://optimistic.etherscan.io',
    description: 'OP Stack L2 — phí rẻ, EVM tương thích 100%',
    pairs: [
      {
        key: 'op_usdc_wbtc',
        label: 'USDC → WBTC',
        description: 'Mua Bitcoin bằng USDC trên Optimism',
        stableSymbol: 'USDC', targetSymbol: 'WBTC',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
        target_asset_address: '0x68f180fcCe6836688e9084f035309E29Bf0A2095',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
      {
        key: 'op_usdc_weth',
        label: 'USDC → WETH',
        description: 'Mua Ethereum bằng USDC trên Optimism',
        stableSymbol: 'USDC', targetSymbol: 'WETH',
        binanceSymbol: 'ETHUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/ethusdt@ticker',
        stable_asset_address: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
        target_asset_address: '0x4200000000000000000000000000000000000006',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
    ],
  },
  {
    key: 'polygon',
    name: 'Polygon PoS',
    icon: '🟣',
    chainId: 137,
    rpc_url: 'https://polygon-rpc.com',
    explorerUrl: 'https://polygonscan.com',
    description: 'Sidechain Ethereum — phí rẻ, thanh khoản tốt',
    pairs: [
      {
        key: 'pol_usdc_wbtc',
        label: 'USDC → WBTC',
        description: 'Mua Bitcoin bằng USDC trên Polygon',
        stableSymbol: 'USDC', targetSymbol: 'WBTC',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
        target_asset_address: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
      {
        key: 'pol_usdc_weth',
        label: 'USDC → WETH',
        description: 'Mua Ethereum bằng USDC trên Polygon',
        stableSymbol: 'USDC', targetSymbol: 'WETH',
        binanceSymbol: 'ETHUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/ethusdt@ticker',
        stable_asset_address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
        target_asset_address: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619',
        dex_router_address: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
        dexName: 'Uniswap V3',
      },
    ],
  },
  {
    key: 'bsc',
    name: 'BNB Chain (BSC)',
    icon: '🟡',
    chainId: 56,
    rpc_url: 'https://bsc-dataseed.binance.org',
    explorerUrl: 'https://bscscan.com',
    description: 'Binance Smart Chain — phí rẻ, hệ sinh thái lớn',
    pairs: [
      {
        key: 'bsc_usdt_btcb',
        label: 'USDT → BTCB',
        description: 'Mua Bitcoin (BSC) bằng USDT',
        stableSymbol: 'USDT', targetSymbol: 'BTCB',
        binanceSymbol: 'BTCUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/btcusdt@ticker',
        stable_asset_address: '0x55d398326f99059fF775485246999027B3197955',
        target_asset_address: '0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c',
        dex_router_address: '0x1b81D678ffb9C0263b24A97847620C99d213eB14',
        dexName: 'PancakeSwap V3',
      },
      {
        key: 'bsc_usdt_wbnb',
        label: 'USDT → WBNB',
        description: 'Mua BNB bằng USDT trên BSC',
        stableSymbol: 'USDT', targetSymbol: 'WBNB',
        binanceSymbol: 'BNBUSDT',
        binanceWsUrl: 'wss://stream.binance.com:9443/ws/bnbusdt@ticker',
        stable_asset_address: '0x55d398326f99059fF775485246999027B3197955',
        target_asset_address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        dex_router_address: '0x1b81D678ffb9C0263b24A97847620C99d213eB14',
        dexName: 'PancakeSwap V3',
      },
    ],
  },
] as const;

export default function Home() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  // Tab điều hướng: 'trading' | 'config' | 'wallet' | 'stats'
  const [activeTab, setActiveTab] = useState<'trading' | 'config' | 'wallet' | 'stats'>('trading');

  // Trạng thái lọc theo ngày và thống kê
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [quickFilter, setQuickFilter] = useState<string>('all');

  // Trạng thái chọn Network & Pair preset
  const [selectedNetworkKey, setSelectedNetworkKey] = useState<string>('base');
  const [selectedPairKey, setSelectedPairKey] = useState<string>('base_usdc_wbtc');

  // Trạng thái ví Web3
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [walletBalance, setWalletBalance] = useState<string>('0.00');
  const [walletNetwork, setWalletNetwork] = useState<string>('');
  const [isWalletConnecting, setIsWalletConnecting] = useState<boolean>(false);

  // Trạng thái dữ liệu nhận được từ Backend
  const [currentPrice, setCurrentPrice] = useState<number>(0);
  const [fairPrice, setFairPrice] = useState<number>(0);
  const [btcSma200, setBtcSma200] = useState<number>(0);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [state, setState] = useState<BotState | null>(null);
  const [ethPrice, setEthPrice] = useState<number>(2500);

  // Trạng thái chỉnh sửa cấu hình
  const [formData, setFormData] = useState<AppConfig | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [toggleLoading, setToggleLoading] = useState(false);

  // Tab cấu hình con (Strategy, Web3, Telegram/Binance)
  const [configActiveTab, setConfigActiveTab] = useState<'strategy' | 'web3' | 'telegram_binance'>('strategy');

  // Trạng thái đặt lệnh thủ công
  const [manualLevelIndex, setManualLevelIndex] = useState<number>(1);
  const [manualTradeLoading, setManualTradeLoading] = useState<boolean>(false);

  // Trạng thái sao chép ví
  const [copySuccess, setCopySuccess] = useState<boolean>(false);


  // Dùng ref để track activeTab trong effect mà không trigger reconnect socket
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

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
      if (data.ethPrice) setEthPrice(data.ethPrice);
      setConfig(data.config);
      setState(data.state);

      // Đồng bộ vào form chỉnh sửa nếu ĐANG không mở tab config
      if (activeTabRef.current !== 'config') {
        setFormData(data.config);
      }
    });

    return () => {
      newSocket.disconnect();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Kiểm tra ví đã kết nối từ trước khi tải trang
  useEffect(() => {
    const checkWalletConnected = async () => {
      if (typeof window !== 'undefined' && window.ethereum) {
        try {
          const accounts = await window.ethereum.request({ method: 'eth_accounts' });
          if (accounts && accounts.length > 0) {
            const address = accounts[0];
            setWalletAddress(address);

            const balanceHex = await window.ethereum.request({
              method: 'eth_getBalance',
              params: [address, 'latest']
            });
            const balanceWei = parseInt(balanceHex, 16);
            const balanceEth = balanceWei / 1e18;
            setWalletBalance(balanceEth.toFixed(4));

            const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
            const chainId = parseInt(chainIdHex, 16);
            let networkName = 'Unknown Network';
            if (chainId === 1) networkName = 'Ethereum Mainnet';
            else if (chainId === 8453) networkName = 'Base Mainnet';
            else if (chainId === 84532) networkName = 'Base Sepolia';
            else if (chainId === 11155111) networkName = 'Sepolia Testnet';
            setWalletNetwork(networkName);
          }
        } catch (err) {
          console.error('Lỗi khi kiểm tra ví đã kết nối:', err);
        }
      }
    };
    checkWalletConnected();
  }, []);

  // Đăng ký các listener sự kiện thay đổi ví
  useEffect(() => {
    if (typeof window !== 'undefined' && window.ethereum) {
      const handleAccounts = async (accounts: string[]) => {
        if (accounts.length > 0) {
          const address = accounts[0];
          setWalletAddress(address);
          try {
            const balanceHex = await window.ethereum.request({
              method: 'eth_getBalance',
              params: [address, 'latest']
            });
            const balanceWei = parseInt(balanceHex, 16);
            const balanceEth = balanceWei / 1e18;
            setWalletBalance(balanceEth.toFixed(4));
          } catch (e) {
            console.error('Lỗi lấy số dư ví:', e);
          }
        } else {
          setWalletAddress('');
          setWalletBalance('0.00');
          setWalletNetwork('');
        }
      };

      const handleChain = (chainIdHex: string) => {
        const chainId = parseInt(chainIdHex, 16);
        let networkName = 'Unknown Network';
        if (chainId === 1) networkName = 'Ethereum Mainnet';
        else if (chainId === 8453) networkName = 'Base Mainnet';
        else if (chainId === 84532) networkName = 'Base Sepolia';
        else if (chainId === 11155111) networkName = 'Sepolia Testnet';
        setWalletNetwork(networkName);
      };

      window.ethereum.on('accountsChanged', handleAccounts);
      window.ethereum.on('chainChanged', handleChain);

      return () => {
        if (window.ethereum.removeListener) {
          window.ethereum.removeListener('accountsChanged', handleAccounts);
          window.ethereum.removeListener('chainChanged', handleChain);
        }
      };
    }
  }, []);

  // Kết nối ví
  const connectWallet = async () => {
    if (typeof window === 'undefined' || !window.ethereum) {
      alert('Không tìm thấy Extension ví Web3 (ví dụ: MetaMask). Vui lòng cài đặt và thử lại!');
      return;
    }
    setIsWalletConnecting(true);
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      if (accounts && accounts.length > 0) {
        const address = accounts[0];
        setWalletAddress(address);

        const balanceHex = await window.ethereum.request({
          method: 'eth_getBalance',
          params: [address, 'latest']
        });
        const balanceWei = parseInt(balanceHex, 16);
        const balanceEth = balanceWei / 1e18;
        setWalletBalance(balanceEth.toFixed(4));

        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        const chainId = parseInt(chainIdHex, 16);
        let networkName = 'Unknown Network';
        if (chainId === 1) networkName = 'Ethereum Mainnet';
        else if (chainId === 8453) networkName = 'Base Mainnet';
        else if (chainId === 84532) networkName = 'Base Sepolia';
        else if (chainId === 11155111) networkName = 'Sepolia Testnet';
        setWalletNetwork(networkName);
      }
    } catch (error: any) {
      console.error('Lỗi kết nối ví:', error);
      alert('Lỗi kết nối ví: ' + (error.message || error));
    } finally {
      setIsWalletConnecting(false);
    }
  };

  // Chuyển đổi giữa chế độ Demo và Real (yêu cầu kết nối ví khi chạy thật)
  const [modeLoading, setModeLoading] = useState(false);
  const handleSetRealMode = async (goReal: boolean) => {
    if (goReal) {
      // Bắt buộc phải kết nối ví Extension Chrome trước
      if (!walletAddress) {
        const confirm = window.confirm(
          '⚠️ Bạn cần kết nối Ví Extension Chrome (MetaMask/Coinbase) trước khi chuyển sang chế độ thật!\n\nNhấn OK để đến trang kết nối ví.'
        );
        if (confirm) setActiveTab('wallet');
        return;
      }
      // Xác nhận lần cuối
      const ok = window.confirm(
        `🚨 CẢNH BÁO QUAN TRỌNG!\n\nBạn đang chuyển sang CHẾ ĐỘ GIAO DỊCH THẬT.\n\n• Bot sẽ dùng tài sản USDC/WBTC thật trong ví\n• Mỗi lệnh mua/bán sẽ tốn Gas thật trên Base L2\n• Không thể hoàn tác các giao dịch đã thực hiện!\n\nVí đang kết nối: ${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}\n\nBạn có CHẮC CHẮN muốn tiếp tục không?`
      );
      if (!ok) return;
    }

    setModeLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/trading/set-mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulation: !goReal, walletAddress }),
      });
      const data = await res.json();
      if (data.success) {
        setConfig(data.config);
        alert(data.message);
      } else {
        alert(`❌ Không thể đổi chế độ:\n\n${data.error}`);
      }
    } catch (err: any) {
      alert(`Lỗi hệ thống: ${err.message || err}`);
    } finally {
      setModeLoading(false);
    }
  };

  // Thực hiện giao dịch thủ công (Demo/Real swap)
  const handleManualTrade = async (type: 'BUY' | 'SELL') => {
    setManualTradeLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/trading/manual-trade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, levelIndex: manualLevelIndex }),
      });
      const data = await res.json();
      if (data.success) {
        alert(`Lệnh ${type === 'BUY' ? 'MUA' : 'BÁN'} thủ công tầng ${manualLevelIndex} đã được kích hoạt thành công!`);
        setState(data.state);
      } else {
        alert(`Lỗi thực thi lệnh: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Lỗi hệ thống: ${err.message || err}`);
    } finally {
      setManualTradeLoading(false);
    }
  };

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
        setActiveTab('trading');
      }
    } catch (err) {
      console.error('Lỗi khi cập nhật cấu hình:', err);
    } finally {
      setSaveLoading(false);
    }
  };

  // Thay đổi trường cấu hình
  const handleNestedConfigChange = (
    section: 'gateways' | 'tokens' | 'risk_management' | 'grid_strategy' | 'telegram' | 'web3' | 'binance_api',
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

  // Bộ lọc nhanh theo ngày trong Thống kê
  const applyQuickFilter = (type: string) => {
    setQuickFilter(type);
    const today = new Date();
    const formatDate = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    if (type === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (type === 'today') {
      const todayStr = formatDate(today);
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (type === '7days') {
      const pastDate = new Date();
      pastDate.setDate(today.getDate() - 7);
      setStartDate(formatDate(pastDate));
      setEndDate(formatDate(today));
    } else if (type === '30days') {
      const pastDate = new Date();
      pastDate.setDate(today.getDate() - 30);
      setStartDate(formatDate(pastDate));
      setEndDate(formatDate(today));
    }
  };

  // Kiểm tra lệnh có nằm trong khoảng ngày lọc không
  const isTradeInDateRange = (tradeTimestamp: string) => {
    if (!startDate && !endDate) return true;
    const tradeDate = new Date(tradeTimestamp);

    if (startDate) {
      const start = new Date(startDate + 'T00:00:00');
      if (tradeDate < start) return false;
    }
    if (endDate) {
      const end = new Date(endDate + 'T23:59:59');
      if (tradeDate > end) return false;
    }
    return true;
  };

  // Tính toán các chu kỳ lưới đã hoàn thành (BUY & SELL khớp nhau)
  const getMatchedGridCycles = () => {
    if (!state || !state.history) return [];

    // Sắp xếp lịch sử giao dịch từ cũ đến mới (ngược của history) và chỉ lấy lệnh SUCCESS
    const sortedHistory = [...state.history]
      .filter(t => t.status === 'SUCCESS')
      .reverse();

    const levelTrades: { [key: number]: TradeHistory[] } = {};
    sortedHistory.forEach(trade => {
      if (!levelTrades[trade.levelIndex]) {
        levelTrades[trade.levelIndex] = [];
      }
      levelTrades[trade.levelIndex].push(trade);
    });

    const cycles: Array<{
      levelIndex: number;
      buyTrade: TradeHistory;
      sellTrade: TradeHistory;
      profitUsdc: number;
      realizationTime: string;
    }> = [];

    Object.keys(levelTrades).forEach(levelKey => {
      const levelNum = parseInt(levelKey);
      const trades = levelTrades[levelNum];

      let currentBuy: TradeHistory | null = null;
      trades.forEach(trade => {
        if (trade.type === 'BUY') {
          currentBuy = trade;
        } else if (trade.type === 'SELL' && currentBuy) {
          const profit = trade.amountUsdc - currentBuy.amountUsdc;
          cycles.push({
            levelIndex: levelNum,
            buyTrade: currentBuy,
            sellTrade: trade,
            profitUsdc: profit,
            realizationTime: trade.timestamp,
          });
          currentBuy = null; // Reset để ghép cặp chu kỳ tiếp theo của mốc lưới này
        }
      });
    });

    // Sắp xếp chu kỳ từ mới đến cũ theo thời gian chốt lời (SELL)
    return cycles.sort((a, b) => new Date(b.realizationTime).getTime() - new Date(a.realizationTime).getTime());
  };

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

  // Cài đặt thang đo cho Grid Visualizer
  const maxPrice = fairPrice > 0 ? fairPrice * 1.02 : 100000;
  const minPrice = fairPrice > 0 && config
    ? fairPrice * (1 - config.grid_strategy.grid_step_percent * (config.grid_strategy.max_grid_levels + 1))
    : 50000;
  const getPricePercent = (price: number, min: number, max: number) => {
    const range = max - min;
    if (range <= 0) return 50;
    const pct = ((max - price) / range) * 100;
    return Math.max(0, Math.min(100, pct));
  };

  const copyAddressToClipboard = () => {
    if (walletAddress) {
      navigator.clipboard.writeText(walletAddress);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    }
  };

  return (
    <div className="app-layout">
      {/* SIDEBAR NAVIGATION */}
      <aside className="app-sidebar">
        <div className="sidebar-logo">
          <Activity size={24} className="text-neon-blue" />
          <h2 className="sidebar-logo-text">ANTIGRAVITY BOT</h2>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`sidebar-nav-item ${activeTab === 'trading' ? 'active' : ''}`}
            onClick={() => setActiveTab('trading')}
          >
            <LayoutDashboard size={18} />
            <span>Giao dịch (Trading)</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'config' ? 'active' : ''}`}
            onClick={() => setActiveTab('config')}
          >
            <Settings size={18} />
            <span>Cấu hình (Config)</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'wallet' ? 'active' : ''}`}
            onClick={() => setActiveTab('wallet')}
          >
            <Wallet size={18} />
            <span>Ví Extension Chrome</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'stats' ? 'active' : ''}`}
            onClick={() => setActiveTab('stats')}
          >
            <BarChart3 size={18} />
            <span>Thống kê (Stats)</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          {/* Bot Control Quick Info */}
          <div className="sidebar-footer-info" style={{ padding: '0 8px', fontSize: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ color: 'var(--text-muted)' }}>Mạng Backend:</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: connected ? 'var(--color-neon-green)' : 'var(--color-neon-red)' }}>
                <span className={`wallet-status-dot ${connected ? 'connected' : 'disconnected'}`} style={{ width: '6px', height: '6px' }}></span>
                {connected ? 'CONNECTED' : 'OFFLINE'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)' }}>Trạng thái Bot:</span>
              <span>{renderStatusBadge()}</span>
            </div>
          </div>

          {/* MODE INDICATOR */}
          {config && (
            <div style={{
              margin: '12px 8px 8px',
              padding: '10px 14px',
              borderRadius: '10px',
              background: config.simulation
                ? 'rgba(0, 180, 255, 0.08)'
                : 'rgba(255, 50, 50, 0.1)',
              border: `1px solid ${config.simulation ? 'rgba(0,180,255,0.3)' : 'rgba(255,80,80,0.4)'}`,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}>
              <span style={{
                width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0,
                background: config.simulation ? 'var(--color-neon-blue)' : 'var(--color-neon-red)',
                boxShadow: `0 0 8px ${config.simulation ? 'var(--color-neon-blue)' : 'var(--color-neon-red)'}`,
                animation: 'pulse 1.5s infinite',
              }}></span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: config.simulation ? 'var(--color-neon-blue)' : 'var(--color-neon-red)' }}>
                  {config.simulation ? '🧪 Chế độ DEMO' : '⚡ Chế độ THẬT'}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {config.simulation ? 'Giao dịch giả lập, an toàn' : 'Tài sản thật — cẩn thận!'}
                </div>
              </div>
            </div>
          )}

          {/* REAL MODE TOGGLE BUTTON */}
          {config && (
            config.simulation ? (
              <button
                id="sidebar-btn-go-real"
                onClick={() => handleSetRealMode(true)}
                disabled={modeLoading}
                title={walletAddress ? `Chạy thật với ví ${walletAddress.slice(0, 6)}...` : 'Yêu cầu kết nối ví trước'}
                style={{
                  width: 'calc(100% - 16px)',
                  margin: '0 8px 8px',
                  padding: '10px 14px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  letterSpacing: '0.3px',
                  background: walletAddress
                    ? 'linear-gradient(135deg, #ff4444 0%, #cc1111 100%)'
                    : 'rgba(255,255,255,0.05)',
                  border: `1px solid ${walletAddress ? '#ff4444' : 'rgba(255,255,255,0.12)'}`,
                  borderRadius: '10px',
                  color: walletAddress ? '#fff' : 'var(--text-muted)',
                  cursor: modeLoading ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  transition: 'all 0.2s',
                  boxShadow: walletAddress ? '0 0 16px rgba(255,50,50,0.35)' : 'none',
                }}
              >
                {modeLoading ? (
                  <><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Đang xử lý...</>
                ) : walletAddress ? (
                  <><ExternalLink size={14} /> Chạy Thật (Real)</>
                ) : (
                  <><Wallet size={14} /> Kết nối ví để chạy thật</>
                )}
              </button>
            ) : (
              <button
                id="sidebar-btn-go-demo"
                onClick={() => handleSetRealMode(false)}
                disabled={modeLoading}
                style={{
                  width: 'calc(100% - 16px)',
                  margin: '0 8px 8px',
                  padding: '10px 14px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  background: 'rgba(0,180,255,0.1)',
                  border: '1px solid rgba(0,180,255,0.35)',
                  borderRadius: '10px',
                  color: 'var(--color-neon-blue)',
                  cursor: modeLoading ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  transition: 'all 0.2s',
                }}
              >
                {modeLoading ? (
                  <><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Đang xử lý...</>
                ) : (
                  <><Shield size={14} /> Về Demo (An toàn)</>
                )}
              </button>
            )
          )}

          {/* Quick Start/Stop Action */}
          <button
            id="sidebar-btn-toggle"
            className={`btn ${state?.status === 'RUNNING' ? 'btn-danger' : 'btn-success'}`}
            style={{ width: '100%', padding: '8px 16px', fontSize: '0.9rem' }}
            onClick={handleToggleBot}
            disabled={toggleLoading}
          >
            {state?.status === 'RUNNING' ? (
              <><Pause size={14} /> Dừng Bot</>
            ) : (
              <><Play size={14} /> Khởi động</>
            )}
          </button>
        </div>
      </aside>


      {/* MAIN CONTENT AREA */}
      <main className="app-main">
        {/* TOP BAR / HEADER */}
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px', flexWrap: 'wrap', gap: '20px', borderBottom: '1px solid var(--border-color)', paddingBottom: '20px' }}>
          <div>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 850, background: 'linear-gradient(135deg, #00f2fe, #4facfe)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              {activeTab === 'trading' && 'BẢNG ĐIỀU KHIỂN HOẠT ĐỘNG'}
              {activeTab === 'config' && 'CẤU HÌNH THAM SỐ BỘ LỌC'}
              {activeTab === 'wallet' && 'KẾT NỐI VÍ CHROME EXTENSION'}
              {activeTab === 'stats' && 'HIỆU SUẤT & THỐNG KÊ CHI TIẾT'}
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
              {activeTab === 'trading' && 'Xem giá Bitcoin thực thời, trạng thái rải lưới và lịch sử giao dịch.'}
              {activeTab === 'config' && 'Quản lý thông số chiến lược mua bán, bảo vệ rủi ro và các API Gateway.'}
              {activeTab === 'wallet' && 'Kết nối ví cá nhân MetaMask / Coinbase để quản lý số dư và giao dịch thực tế.'}
              {activeTab === 'stats' && 'Xem báo cáo lợi nhuận thực tế, volume giao dịch và phân tích hiệu suất theo thời gian.'}
            </p>
          </div>

          {/* Web3 Connect Header Badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {walletAddress ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0, 255, 87, 0.05)', border: '1px solid rgba(0, 255, 87, 0.2)', padding: '8px 16px', borderRadius: '10px' }}>
                <span className="wallet-status-dot connected"></span>
                <span style={{ fontSize: '0.85rem', fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--color-neon-green)' }}>
                  {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)} ({walletNetwork || 'Web3'})
                </span>
              </div>
            ) : (
              <button className="btn btn-secondary" style={{ padding: '8px 16px', fontSize: '0.85rem' }} onClick={() => setActiveTab('wallet')}>
                <Link size={14} /> Kết nối ví Chrome
              </button>
            )}
          </div>
        </header>

        {/* GLOBAL MODE BANNER (DEMO vs REAL) */}
        {config && (
          <div className={`mode-banner ${config.simulation ? 'mode-banner-demo' : 'mode-banner-real'}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {config.simulation ? (
                <>
                  <span className="wallet-status-dot connected" style={{ background: 'var(--color-neon-blue)', boxShadow: '0 0 10px var(--color-neon-blue)' }}></span>
                  <span style={{ fontWeight: 800, color: 'var(--color-neon-blue)', letterSpacing: '0.5px', fontSize: '0.9rem' }}>
                    🧪 CHẾ ĐỘ GIẢ LẬP (DEMO MODE ACTIVE)
                  </span>
                </>
              ) : (
                <>
                  <span className="wallet-status-dot connected" style={{ background: 'var(--color-neon-red)', boxShadow: '0 0 10px var(--color-neon-red)' }}></span>
                  <span style={{ fontWeight: 800, color: 'var(--color-neon-red)', letterSpacing: '0.5px', fontSize: '0.9rem' }}>
                    ⚠️ CHẾ ĐỘ GIAO DỊCH THẬT (REAL ON-CHAIN SWAPS)
                  </span>
                </>
              )}
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
              {config.simulation
                ? 'Tất cả các giao dịch lưới/thủ công đều chạy trên số dư ảo, hoàn toàn không tốn phí Gas hay Token thật.'
                : 'CẢNH BÁO: Bot đang sử dụng tài sản và Gas thật trong ví của bạn trên mạng Base L2!'
              }
            </div>
          </div>
        )}

        {/* WARNING / LOCK STATES */}
        {state?.pending_lock && activeTab === 'trading' && (
          <div className="glass-panel" style={{ borderColor: 'var(--color-neon-yellow)', background: 'rgba(245, 158, 11, 0.05)', marginBottom: '24px', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '14px', borderRadius: '12px' }}>
            <AlertTriangle className="text-neon-yellow" style={{ animation: 'pulse 1s infinite' }} />
            <div>
              <h4 style={{ color: 'var(--color-neon-yellow)', fontWeight: 700 }}>PENDING SWAP LOCK KÍCH HOẠT</h4>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                Đang thực hiện lệnh Swap On-chain. Mọi tín hiệu mua mới đều bị khoá để bảo vệ ví khỏi việc nổ lệnh kép.
              </p>
            </div>
          </div>
        )}

        {/* TAB 1: TRADING / DASHBOARD */}
        {activeTab === 'trading' && (
          <div className="tab-content trading-dashboard-layout">

            {/* COLUMN 1: LEFT SIDEBAR (LIVE METRICS & VALUATION) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* PRICE CARD */}
              <div className="glass-panel" style={{ position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', top: '10px', right: '10px', opacity: 0.1 }}>
                  <Activity size={100} className="text-neon-blue" />
                </div>
                <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                  <Activity size={16} className="text-neon-blue" /> Giá Bitcoin (Binance Feed)
                </h3>
                <div style={{ fontSize: '2.8rem', fontWeight: 800, fontFamily: 'var(--font-mono)', lineHeight: 1.1, marginBottom: '12px' }} className="text-neon-blue">
                  ${currentPrice ? currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Giá mượt (SMA 20)</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                      ${fairPrice ? fairPrice.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>SMA 200 Ngày</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 600, fontFamily: 'var(--font-mono)', color: currentPrice <= btcSma200 ? 'var(--color-neon-green)' : 'var(--color-neon-red)' }}>
                      ${btcSma200 ? btcSma200.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
                    </div>
                  </div>
                </div>

                {/* L1 Safety Filter Banner */}
                <div style={{ marginTop: '20px', padding: '12px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', background: currentPrice <= btcSma200 ? 'rgba(0, 255, 87, 0.05)' : 'rgba(255, 0, 127, 0.05)', border: `1px solid ${currentPrice <= btcSma200 ? 'rgba(0, 255, 87, 0.15)' : 'rgba(255, 0, 127, 0.15)'}` }}>
                  <Info size={16} className={currentPrice <= btcSma200 ? 'text-neon-green' : 'text-neon-red'} />
                  <span>
                    SMA200 Filter: {currentPrice <= btcSma200
                      ? 'Đủ điều kiện rải lưới mua'
                      : 'KHOÁ MUA (Tránh đu đỉnh)'
                    }
                  </span>
                </div>
              </div>

              {/* WALLET & RISK PROTECTION CARD */}
              <div className="glass-panel">
                <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                  <Wallet size={16} className="text-neon-purple" /> Số Dư Tài Sản
                </h3>

                {/* Balances */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '24px' }}>
                  {/* USDC row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                    <div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '3px' }}>Số dư USDC (Lưới)</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        ≈ <span style={{ color: 'var(--color-neon-green)', fontWeight: 600 }}>
                          ${state ? state.simulated_balances.usdc.toFixed(2) : '0.00'} USDT
                        </span>
                      </div>
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.95rem' }} className="text-neon-blue">
                      {state ? state.simulated_balances.usdc.toFixed(2) : '0.00'} USDC
                    </span>
                  </div>

                  {/* WBTC row */}
                  {(() => {
                    const wbtcAmt = state ? state.simulated_balances.wbtc : 0;
                    const wbtcUsdt = wbtcAmt * currentPrice;
                    return (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                        <div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '3px' }}>Số dư WBTC (Lưới)</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            ≈ <span style={{ color: 'var(--color-neon-yellow)', fontWeight: 600 }}>
                              ${wbtcUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
                            </span>
                            {currentPrice > 0 && <span style={{ marginLeft: '6px', opacity: 0.6 }}>@ ${currentPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>}
                          </div>
                        </div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.95rem' }}>
                          {wbtcAmt.toFixed(6)} WBTC
                        </span>
                      </div>
                    );
                  })()}

                  {/* ETH Gas row */}
                  {(() => {
                    const ethAmt = state ? state.simulated_balances.eth : 0;
                    const ethUsdt = ethAmt * ethPrice;
                    const isLowGas = state && state.simulated_balances.eth < (config?.risk_management.min_gas_eth_buffer ?? 0.005);
                    return (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: isLowGas ? 'rgba(255,50,50,0.05)' : 'rgba(255,255,255,0.02)', borderRadius: '8px', border: `1px solid ${isLowGas ? 'rgba(255,50,50,0.2)' : 'var(--border-color)'}` }}>
                        <div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '3px' }}>Gas ETH (Base L2)</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            ≈ <span style={{ color: isLowGas ? 'var(--color-neon-red)' : 'var(--color-neon-green)', fontWeight: 600 }}>
                              ${ethUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
                            </span>
                            {ethPrice > 0 && <span style={{ marginLeft: '6px', opacity: 0.6 }}>@ ${ethPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>}
                          </div>
                        </div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.95rem', color: isLowGas ? 'var(--color-neon-red)' : 'var(--color-neon-green)' }}>
                          {ethAmt.toFixed(4)} ETH
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {/* Total valuation & Drawdown */}
                <div style={{ padding: '16px', background: 'rgba(0,0,0,0.2)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Tổng tài sản định giá:</span>
                    <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>${totalAssets.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Đỉnh tài sản:</span>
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

            {/* COLUMN 2: RIGHT DETAIL VIEW (GRID VISUALIZER, ACTIVE LEVELS, MANUAL TRADE, HISTORY) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

              {/* ROW 1: GRID VISUALIZER & ACTIVE GRID LEVELS */}
              <div className="trading-columns" style={{ marginBottom: 0 }}>
                {/* SUB-COLUMN 1: VISUAL PRICE GRID LADDER */}
                <div className="price-ladder-card" style={{ minHeight: '420px' }}>
                  <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                    <Activity size={16} className="text-neon-yellow" /> Thang đo trực quan lưới (Ladder)
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '16px' }}>
                    Mua ở bên trái 🟢 | Chốt lời ở bên phải 🔵
                  </p>

                  <div className="price-ladder-container" style={{ minHeight: '320px' }}>
                    <div className="price-ladder-track"></div>

                    {/* Current Price Line */}
                    <div
                      className="price-ladder-line current-price"
                      style={{ top: `${getPricePercent(currentPrice, minPrice, maxPrice)}%` }}
                    >
                      <span className="price-ladder-label">
                        <TrendingDown size={12} /> GIÁ HIỆN TẠI
                      </span>
                      <span className="price-ladder-val">
                        ${currentPrice ? currentPrice.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '0.00'}
                      </span>
                    </div>

                    {/* Grid Levels Lines */}
                    {config && Array.from({ length: config.grid_strategy.max_grid_levels }).map((_, idx) => {
                      const levelNum = idx + 1;
                      const targetBuyPrice = fairPrice * (1 - (config.grid_strategy.grid_step_percent * levelNum));
                      const activeLevel = state?.active_levels.find(l => l.levelIndex === levelNum);

                      return (
                        <React.Fragment key={`ladder-${levelNum}`}>
                          {/* Target Buy Price Line */}
                          <div
                            className="price-ladder-line buy-grid"
                            style={{
                              top: `${getPricePercent(targetBuyPrice, minPrice, maxPrice)}%`,
                              opacity: activeLevel ? 0.35 : 1
                            }}
                          >
                            <span className="price-ladder-label">LƯỚI MUA {levelNum}</span>
                            <span className="price-ladder-val">${targetBuyPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                          </div>

                          {/* Active TP Price Line */}
                          {activeLevel && (
                            <div
                              className="price-ladder-line sell-grid"
                              style={{ top: `${getPricePercent(activeLevel.tpPrice, minPrice, maxPrice)}%` }}
                            >
                              <span className="price-ladder-val">${activeLevel.tpPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                              <span className="price-ladder-label">CHỐT LỜI {levelNum}</span>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>

                {/* SUB-COLUMN 2: ACTIVE GRID LEVELS LIST */}
                <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: '420px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                      <Layers size={16} className="text-neon-green" /> Thiết Lập Lưới & Chốt Lời
                    </h3>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      Bước: {config ? (config.grid_strategy.grid_step_percent * 100).toFixed(2) : '0.00'}%
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', maxHeight: '320px', flex: 1 }}>
                    {config && Array.from({ length: config.grid_strategy.max_grid_levels }).map((_, idx) => {
                      const levelNum = idx + 1;
                      const targetBuyPrice = fairPrice * (1 - (config.grid_strategy.grid_step_percent * levelNum));
                      const targetTpPrice = targetBuyPrice * (1 + config.grid_strategy.grid_step_percent);
                      const activeLevel = state?.active_levels.find(l => l.levelIndex === levelNum);
                      const isOpen = !!activeLevel;

                      return (
                        <div
                          key={levelNum}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '10px 14px',
                            background: isOpen ? 'rgba(0, 255, 87, 0.04)' : 'rgba(0, 0, 0, 0.15)',
                            border: `1px solid ${isOpen ? 'rgba(0, 255, 87, 0.2)' : 'var(--border-color)'}`,
                            borderRadius: '10px',
                            transition: 'all 0.2s ease',
                            fontSize: '0.85rem'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '50%',
                              background: isOpen ? 'var(--color-neon-green)' : 'rgba(255,255,255,0.05)',
                              color: isOpen ? '#060814' : 'var(--text-secondary)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              fontFamily: 'var(--font-mono)'
                            }}>
                              {levelNum}
                            </div>
                            <div>
                              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Mốc mua</div>
                              <div style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                                ${targetBuyPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                          </div>

                          {isOpen ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'right' }}>
                              <div>
                                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Chốt lời (TP)</div>
                                <div style={{ fontWeight: 600, color: 'var(--color-neon-green)', fontFamily: 'var(--font-mono)' }}>
                                  ${activeLevel.tpPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </div>
                              </div>
                              <span className="badge badge-running" style={{ fontSize: '0.65rem', padding: '2px 8px' }}>MỞ</span>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'right' }}>
                              <div>
                                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>TP dự kiến</div>
                                <div style={{ fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                  ${targetTpPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </div>
                              </div>
                              <span className="badge" style={{ background: 'rgba(255,255,255,0.02)', color: 'var(--text-muted)', border: '1px solid var(--border-color)', fontSize: '0.65rem', padding: '2px 8px' }}>SẴN SÀNG</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* ROW 2: DETECTED MANUAL ORDER PANEL (STANDALONE CARD) */}
              <div className="glass-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Play size={16} className="text-neon-blue" /> Bảng Đặt Lệnh Thử Nghiệm (Manual Order)
                  </h3>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: config?.simulation ? 'var(--color-neon-blue)' : 'var(--color-neon-red)' }}>
                    {config?.simulation ? '🧪 ĐANG CHẠY DEMO' : '⚠️ ĐANG CHẠY THẬT'}
                  </span>
                </div>

                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '16px' }}>
                  {config?.simulation
                    ? 'Bạn đang trong chế độ giả lập. Lệnh đặt dưới đây sẽ mô phỏng việc swap thành công và cộng/trừ số dư ảo.'
                    : 'CHÚ Ý: Bot đang chạy thật. Click nút dưới đây sẽ gửi giao dịch swap thực tế lên chuỗi Base L2 bằng ví bot.'
                  }
                </p>

                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: 600 }}>CHỌN TẦNG LƯỚI KHỚP LỆNH:</div>
                  <div className="manual-level-btn-grid">
                    {config && Array.from({ length: config.grid_strategy.max_grid_levels }).map((_, idx) => {
                      const levelNum = idx + 1;
                      const isSelected = manualLevelIndex === levelNum;
                      const activeLevel = state?.active_levels.find(l => l.levelIndex === levelNum);
                      const isOpen = !!activeLevel;

                      return (
                        <button
                          key={levelNum}
                          type="button"
                          className={`manual-level-select-btn ${isSelected ? 'active' : ''} ${isSelected && isOpen ? 'level-open' : ''}`}
                          onClick={() => setManualLevelIndex(levelNum)}
                        >
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>MỨC LƯỚI</span>
                          <span style={{ fontSize: '1.1rem', fontWeight: 800 }}>{levelNum}</span>
                          <span style={{ fontSize: '0.65rem', opacity: 0.8 }}>
                            {isOpen ? 'ĐANG MỞ' : 'CHỜ MUA'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="manual-trade-container">
                  <button
                    className="manual-trade-btn buy"
                    onClick={() => handleManualTrade('BUY')}
                    disabled={manualTradeLoading || !state || state.pending_lock}
                    style={{ padding: '12px 20px', minHeight: '60px' }}
                  >
                    <TrendingDown size={18} />
                    <span style={{ fontSize: '0.85rem' }}>MUA THỦ CÔNG (ENTRY)</span>
                    <span style={{ fontSize: '0.65rem', fontWeight: 500, opacity: 0.8 }}>Khớp mua tầng {manualLevelIndex}</span>
                  </button>

                  <button
                    className="manual-trade-btn sell"
                    onClick={() => handleManualTrade('SELL')}
                    disabled={manualTradeLoading || !state || state.pending_lock}
                    style={{ padding: '12px 20px', minHeight: '60px' }}
                  >
                    <TrendingUp size={18} />
                    <span style={{ fontSize: '0.85rem' }}>BÁN TP THỦ CÔNG (EXIT)</span>
                    <span style={{ fontSize: '0.65rem', fontWeight: 500, opacity: 0.8 }}>Chốt lời tầng {manualLevelIndex}</span>
                  </button>
                </div>
              </div>

              {/* ROW 3: SWAP TRANSACTIONS LOG */}
              <div className="glass-panel">
                <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                  <History size={16} className="text-neon-blue" /> Lịch sử sự kiện & Lệnh Swap (Base L2)
                </h3>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        <th style={{ padding: '12px 8px' }}>Thời gian</th>
                        <th style={{ padding: '12px 8px' }}>Tầng</th>
                        <th style={{ padding: '12px 8px' }}>Loại</th>
                        <th style={{ padding: '12px 8px' }}>Giá khớp</th>
                        <th style={{ padding: '12px 8px' }}>Giá trị USDC</th>
                        <th style={{ padding: '12px 8px' }}>Lượng WBTC</th>
                        <th style={{ padding: '12px 8px' }}>Trạng thái</th>
                        <th style={{ padding: '12px 8px' }}>BaseScan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state && state.history.length > 0 ? (
                        state.history.map((log) => (
                          <tr
                            key={log.id}
                            style={{
                              borderBottom: '1px solid rgba(255,255,255,0.03)',
                              fontSize: '0.85rem',
                              transition: 'background 0.2s',
                            }}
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
                                {log.type === 'BUY' ? 'MUA' : 'BÁN chốt lời'}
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
                              {log.txHash && log.txHash !== '0xmanual-tp-entry' ? (
                                <a
                                  href={`https://basescan.org/tx/${log.txHash}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: 'var(--color-neon-blue)', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                                >
                                  L2 Scan <ExternalLink size={12} />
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
                            Chưa ghi nhận giao dịch nào. Bật bot để tự động quét tín hiệu rải lưới!
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* TAB 2: CONFIGURATION */}
        {activeTab === 'config' && (
          <div className="tab-content glass-panel" style={{ boxShadow: 'var(--glow-blue)', border: '1px solid rgba(0, 242, 254, 0.2)' }}>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '24px', color: 'var(--color-neon-blue)', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Settings className="text-neon-blue" /> ĐIỀU CHỈNH THAM SỐ CẤU HÌNH BOT
            </h2>

            {/* Sub-tabs for configuration */}
            <div className="config-tabs" style={{ display: 'flex', gap: '10px', marginBottom: '24px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`config-tab-btn ${configActiveTab === 'strategy' ? 'active' : ''}`}
                onClick={() => setConfigActiveTab('strategy')}
              >
                <Layers size={16} /> Chiến lược & Rủi ro
              </button>
              <button
                type="button"
                className={`config-tab-btn ${configActiveTab === 'web3' ? 'active' : ''}`}
                onClick={() => setConfigActiveTab('web3')}
              >
                <Wallet size={16} /> Kết nối Web3 & RPC
              </button>
              <button
                type="button"
                className={`config-tab-btn ${configActiveTab === 'telegram_binance' ? 'active' : ''}`}
                onClick={() => setConfigActiveTab('telegram_binance')}
              >
                <Info size={16} /> Cổng liên kết API
              </button>
            </div>

            <form onSubmit={handleConfigSubmit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: '30px' }}>
                {/* SUBTAB 1: STRATEGY & RISK */}
                {configActiveTab === 'strategy' && (
                  <>
                    {/* CATEGORY 1: CORE GRID STRATEGY */}
                    <div style={{ padding: '20px', background: 'rgba(255,255,255,0.01)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-neon-green)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Layers size={18} /> 1. CHIẾN LƯỢC LƯỚI (GRID STRATEGY)
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px' }}>
                        <div>
                          <label className="form-label">Bước lưới % (Grid Step Percent)</label>
                          <input
                            id="input-grid-step"
                            type="number"
                            step="0.0001"
                            className="form-input"
                            value={formData?.grid_strategy.grid_step_percent ?? 0.0025}
                            onChange={(e) => handleNestedConfigChange('grid_strategy', 'grid_step_percent', parseFloat(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mặc định: 0.0025 = 0.25%</span>
                        </div>
                        <div>
                          <label className="form-label">Số tiền mua mỗi mốc (USDC)</label>
                          <input
                            id="input-order-amount"
                            type="number"
                            className="form-input"
                            value={formData?.grid_strategy.base_order_amount_usdc ?? 5}
                            onChange={(e) => handleNestedConfigChange('grid_strategy', 'base_order_amount_usdc', parseFloat(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mức USDC mua mỗi tầng. Mặc định: 5 USDC</span>
                        </div>
                        <div>
                          <label className="form-label">Tổng số mốc lưới tối đa (Max levels)</label>
                          <input
                            id="input-max-levels"
                            type="number"
                            className="form-input"
                            value={formData?.grid_strategy.max_grid_levels ?? 6}
                            onChange={(e) => handleNestedConfigChange('grid_strategy', 'max_grid_levels', parseInt(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Số mốc lưới tối đa. Mặc định: 6</span>
                        </div>
                        <div>
                          <label className="form-label">Token Target (Địa chỉ WBTC trên Base)</label>
                          <input
                            id="input-target-token"
                            type="text"
                            className="form-input"
                            style={{ fontSize: '0.8rem' }}
                            value={formData?.tokens.target_asset_address ?? ''}
                            onChange={(e) => handleNestedConfigChange('tokens', 'target_asset_address', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Token mục tiêu tích luỹ khi rải lưới</span>
                        </div>
                        <div>
                          <label className="form-label">Token Stablecoin (Địa chỉ USDC trên Base)</label>
                          <input
                            id="input-stable-token"
                            type="text"
                            className="form-input"
                            style={{ fontSize: '0.8rem' }}
                            value={formData?.tokens.stable_asset_address ?? ''}
                            onChange={(e) => handleNestedConfigChange('tokens', 'stable_asset_address', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Token thanh khoản chính dùng để mua</span>
                        </div>
                      </div>
                    </div>

                    {/* CATEGORY 2: RISK CONTROL */}
                    <div style={{ padding: '20px', background: 'rgba(255,255,255,0.01)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-neon-yellow)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Shield size={18} /> 2. BẢO VỆ RỦI RO (RISK MANAGEMENT)
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px' }}>
                        <div>
                          <label className="form-label">Số dư ETH Gas tối thiểu để chạy bot</label>
                          <input
                            id="input-gas-buffer"
                            type="number"
                            step="0.0001"
                            className="form-input"
                            value={formData?.risk_management.min_gas_eth_buffer ?? 0.005}
                            onChange={(e) => handleNestedConfigChange('risk_management', 'min_gas_eth_buffer', parseFloat(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Dưới mức này bot tự động dừng. Mặc định: 0.005 ETH</span>
                        </div>
                        <div>
                          <label className="form-label">Drawdown sụt giảm tối đa % (Ví dụ: 0.1 = 10%)</label>
                          <input
                            id="input-max-drawdown"
                            type="number"
                            step="0.01"
                            className="form-input"
                            value={formData?.risk_management.max_drawdown_percent ?? 0.1}
                            onChange={(e) => handleNestedConfigChange('risk_management', 'max_drawdown_percent', parseFloat(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Bảo vệ vốn khi thị trường sập mạnh. Mặc định: 0.1 (10%)</span>
                        </div>
                        <div>
                          <label className="form-label">Độ dài bộ nhớ ticks tính giá trung bình mượt</label>
                          <input
                            id="input-lookback-ticks"
                            type="number"
                            className="form-input"
                            value={formData?.risk_management.lookback_price_ticks ?? 20}
                            onChange={(e) => handleNestedConfigChange('risk_management', 'lookback_price_ticks', parseInt(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Số tick giá lưu trữ để làm mượt nhiễu. Mặc định: 20 ticks</span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* SUBTAB 2: WEB3 CONFIG */}
                {configActiveTab === 'web3' && (
                  <div style={{ padding: '20px', background: 'rgba(255,255,255,0.01)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-neon-purple)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Wallet size={18} /> 3. KẾT NỐI VÍ & RPC (BLOCKCHAIN & NODE)
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px' }}>
                      <div>
                        <label className="form-label">Chế độ hoạt động (Simulation Mode)</label>
                        <select
                          id="select-simulation"
                          className="form-input"
                          value={formData?.simulation ? 'true' : 'false'}
                          onChange={(e) => setFormData(prev => prev ? { ...prev, simulation: e.target.value === 'true' } : null)}
                        >
                          <option value="true">BẬT (Mô phỏng - Không mất tiền ví)</option>
                          <option value="false">TẮT (Giao dịch Ví Thật Base mainnet!)</option>
                        </select>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mặc định: true</span>
                      </div>
                      <div>
                        <label className="form-label">Private Key ví của bạn (Lưu local DB - Không lưu Git)</label>
                        <input
                          id="input-private-key"
                          type="password"
                          className="form-input"
                          style={{ fontSize: '0.8rem' }}
                          placeholder="0x..."
                          value={formData?.web3?.private_key ?? ''}
                          onChange={(e) => handleNestedConfigChange('web3', 'private_key', e.target.value)}
                        />
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Private key dùng để ký lệnh swap khi chạy thực tế</span>
                      </div>
                      {/* ===== NETWORK & PAIR SELECTOR ===== */}
                      <div style={{ gridColumn: '1 / -1' }}>
                        <label className="form-label" style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Layers size={14} /> Chọn Mạng Blockchain
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', marginBottom: '20px' }}>
                          {NETWORK_PRESETS.map(net => (
                            <button
                              key={net.key}
                              type="button"
                              onClick={() => {
                                setSelectedNetworkKey(net.key);
                                const firstPair = net.pairs[0];
                                setSelectedPairKey(firstPair.key);
                                if (formData) {
                                  setFormData({
                                    ...formData,
                                    gateways: { ...formData.gateways, rpc_url: net.rpc_url, binance_ws_url: firstPair.binanceWsUrl },
                                    tokens: { ...formData.tokens, target_asset_address: firstPair.target_asset_address, stable_asset_address: firstPair.stable_asset_address, dex_router_address: firstPair.dex_router_address },
                                    binance_api: { ...formData.binance_api, sma200_symbol: firstPair.binanceSymbol },
                                  });
                                }
                              }}
                              style={{
                                padding: '12px 10px',
                                borderRadius: '10px',
                                border: `1.5px solid ${selectedNetworkKey === net.key ? 'var(--color-neon-blue)' : 'var(--border-color)'}`,
                                background: selectedNetworkKey === net.key ? 'rgba(0,180,255,0.1)' : 'rgba(255,255,255,0.02)',
                                color: selectedNetworkKey === net.key ? 'var(--color-neon-blue)' : 'var(--text-secondary)',
                                cursor: 'pointer',
                                textAlign: 'left',
                                transition: 'all 0.2s',
                                boxShadow: selectedNetworkKey === net.key ? '0 0 12px rgba(0,180,255,0.2)' : 'none',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                  <span style={{ fontSize: '1.2rem', flexShrink: 0 }}>{net.icon}</span>
                                  <span style={{ fontWeight: 700, fontSize: '0.84rem', lineHeight: 1.3 }}>{net.name}</span>
                                </div>
                                <span style={{
                                  flexShrink: 0,
                                  fontSize: '0.65rem',
                                  fontWeight: 600,
                                  padding: '2px 7px',
                                  borderRadius: '20px',
                                  background: selectedNetworkKey === net.key ? 'rgba(0,180,255,0.2)' : 'rgba(255,255,255,0.06)',
                                  color: selectedNetworkKey === net.key ? 'var(--color-neon-blue)' : 'var(--text-muted)',
                                  border: `1px solid ${selectedNetworkKey === net.key ? 'rgba(0,180,255,0.4)' : 'rgba(255,255,255,0.08)'}`,
                                  whiteSpace: 'nowrap',
                                  lineHeight: '18px',
                                }}>
                                  {net.description.split('—')[0].trim()}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.69rem', color: selectedNetworkKey === net.key ? 'rgba(0,180,255,0.7)' : 'var(--text-muted)', marginTop: '6px', lineHeight: 1.4, paddingLeft: '28px' }}>
                                {net.description.split('—')[1]?.trim() ?? ''}
                              </div>
                            </button>
                          ))}
                        </div>

                        {/* PAIR SELECTOR */}
                        {(() => {
                          const net = NETWORK_PRESETS.find(n => n.key === selectedNetworkKey);
                          if (!net) return null;
                          return (
                            <>
                              <label className="form-label" style={{ marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <TrendingUp size={14} /> Chọn Cặp Giao Dịch trên {net.name}
                              </label>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
                                {net.pairs.map(pair => (
                                  <button
                                    key={pair.key}
                                    type="button"
                                    onClick={() => {
                                      setSelectedPairKey(pair.key);
                                      if (formData) {
                                        setFormData({
                                          ...formData,
                                          gateways: { ...formData.gateways, rpc_url: net.rpc_url, binance_ws_url: pair.binanceWsUrl },
                                          tokens: { ...formData.tokens, target_asset_address: pair.target_asset_address, stable_asset_address: pair.stable_asset_address, dex_router_address: pair.dex_router_address },
                                          binance_api: { ...formData.binance_api, sma200_symbol: pair.binanceSymbol },
                                        });
                                      }
                                    }}
                                    style={{
                                      padding: '10px 18px',
                                      borderRadius: '10px',
                                      border: `1.5px solid ${selectedPairKey === pair.key ? 'var(--color-neon-green)' : 'var(--border-color)'}`,
                                      background: selectedPairKey === pair.key ? 'rgba(0,255,87,0.08)' : 'rgba(255,255,255,0.02)',
                                      color: selectedPairKey === pair.key ? 'var(--color-neon-green)' : 'var(--text-secondary)',
                                      cursor: 'pointer',
                                      transition: 'all 0.2s',
                                      textAlign: 'left',
                                      boxShadow: selectedPairKey === pair.key ? '0 0 12px rgba(0,255,87,0.15)' : 'none',
                                    }}
                                  >
                                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{pair.label}</div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>{pair.description} · {pair.dexName}</div>
                                  </button>
                                ))}
                              </div>

                              {/* FILLED VALUES PREVIEW */}
                              {(() => {
                                const selectedPair = net.pairs.find(p => p.key === selectedPairKey);
                                if (!selectedPair) return null;
                                return (
                                  <div style={{ background: 'rgba(0,0,0,0.25)', borderRadius: '10px', padding: '14px 16px', border: '1px solid var(--border-color)', fontSize: '0.75rem' }}>
                                    <div style={{ fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <Info size={13} /> Địa chỉ tự động điền khi lưu cấu hình:
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '6px 12px', fontFamily: 'var(--font-mono)' }}>
                                      <span style={{ color: 'var(--text-muted)' }}>RPC URL:</span>
                                      <span style={{ color: 'var(--color-neon-blue)', wordBreak: 'break-all' }}>{net.rpc_url}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>Stable ({selectedPair.stableSymbol}):</span>
                                      <span style={{ color: 'var(--color-neon-green)', wordBreak: 'break-all' }}>{selectedPair.stable_asset_address}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>Token ({selectedPair.targetSymbol}):</span>
                                      <span style={{ color: 'var(--color-neon-yellow)', wordBreak: 'break-all' }}>{selectedPair.target_asset_address}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>DEX Router:</span>
                                      <span style={{ color: 'var(--text-secondary)', wordBreak: 'break-all' }}>{selectedPair.dex_router_address}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>Giá tham chiếu:</span>
                                      <span style={{ color: 'var(--color-neon-blue)' }}>{selectedPair.binanceSymbol} (Binance)</span>
                                    </div>
                                  </div>
                                );
                              })()}
                            </>
                          );
                        })()}
                      </div>
                      <div>
                        <label className="form-label">Slippage Tolerance swap (Ví dụ: 0.99 = 1%)</label>
                        <input
                          id="input-slippage"
                          type="number"
                          step="0.001"
                          className="form-input"
                          value={formData?.web3?.swap_slippage_tolerance ?? 0.99}
                          onChange={(e) => handleNestedConfigChange('web3', 'swap_slippage_tolerance', parseFloat(e.target.value))}
                        />
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Trượt giá tối đa cho phép. Mặc định: 0.99 (1%)</span>
                      </div>
                      <div>
                        <label className="form-label">Độ trễ giả lập blockchain (ms)</label>
                        <input
                          id="input-sim-delay"
                          type="number"
                          className="form-input"
                          value={formData?.web3?.simulation_delay_ms ?? 2000}
                          onChange={(e) => handleNestedConfigChange('web3', 'simulation_delay_ms', parseInt(e.target.value))}
                        />
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Thời gian chờ swap mô phỏng (ms). Mặc định: 2000</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUBTAB 3: TELEGRAM & BINANCE STREAM */}
                {configActiveTab === 'telegram_binance' && (
                  <>
                    {/* CATEGORY 4: TELEGRAM NOTIFICATIONS */}
                    <div style={{ padding: '20px', background: 'rgba(255,255,255,0.01)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-neon-blue)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Info size={18} /> 4. THÔNG BÁO TELEGRAM (TELEGRAM GATEWAY)
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px' }}>
                        <div>
                          <label className="form-label">Telegram Bot Token (Từ @BotFather)</label>
                          <input
                            id="input-tg-token"
                            type="text"
                            className="form-input"
                            style={{ fontSize: '0.8rem' }}
                            placeholder="Token bot từ Telegram"
                            value={formData?.telegram?.bot_token ?? ''}
                            onChange={(e) => handleNestedConfigChange('telegram', 'bot_token', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mã Token API Bot Telegram</span>
                        </div>
                        <div>
                          <label className="form-label">Telegram Chat ID (ID người nhận tin nhắn)</label>
                          <input
                            id="input-tg-chatid"
                            type="text"
                            className="form-input"
                            placeholder="Chat ID người dùng hoặc group"
                            value={formData?.telegram?.chat_id ?? ''}
                            onChange={(e) => handleNestedConfigChange('telegram', 'chat_id', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Chat ID để nhận báo cáo khớp lệnh từ bot</span>
                        </div>
                      </div>
                    </div>

                    {/* CATEGORY 5: BINANCE STREAM DATA */}
                    <div style={{ padding: '20px', background: 'rgba(255,255,255,0.01)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-neon-purple)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Activity size={18} /> 5. CẤU HÌNH DỮ LIỆU GIÁ (BINANCE FEED & SMA200)
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px' }}>
                        <div>
                          <label className="form-label">Binance WebSocket Stream URL</label>
                          <input
                            id="input-binance-ws"
                            type="text"
                            className="form-input"
                            value={formData?.gateways.binance_ws_url ?? ''}
                            onChange={(e) => handleNestedConfigChange('gateways', 'binance_ws_url', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Cổng Stream giá BTCUSDT thời gian thực</span>
                        </div>
                        <div>
                          <label className="form-label">Binance Klines API Endpoint</label>
                          <input
                            id="input-binance-klines"
                            type="text"
                            className="form-input"
                            value={formData?.binance_api?.binance_klines_url ?? ''}
                            onChange={(e) => handleNestedConfigChange('binance_api', 'binance_klines_url', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Endpoint tính toán SMA 200 ngày</span>
                        </div>
                        <div>
                          <label className="form-label">Symbol so sánh SMA200 (Ví dụ: BTCUSDT)</label>
                          <input
                            id="input-sma-symbol"
                            type="text"
                            className="form-input"
                            value={formData?.binance_api?.sma200_symbol ?? ''}
                            onChange={(e) => handleNestedConfigChange('binance_api', 'sma200_symbol', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Symbol BTC trên Binance</span>
                        </div>
                        <div>
                          <label className="form-label">Nến Interval tính SMA (Ví dụ: 1d = 1 ngày)</label>
                          <input
                            id="input-sma-interval"
                            type="text"
                            className="form-input"
                            value={formData?.binance_api?.sma200_interval ?? ''}
                            onChange={(e) => handleNestedConfigChange('binance_api', 'sma200_interval', e.target.value)}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Khoảng thời gian nến. Mặc định: 1d</span>
                        </div>
                        <div>
                          <label className="form-label">Số lượng nến SMA (Limit - Mặc định: 200)</label>
                          <input
                            id="input-sma-limit"
                            type="number"
                            className="form-input"
                            value={formData?.binance_api?.sma200_limit ?? 200}
                            onChange={(e) => handleNestedConfigChange('binance_api', 'sma200_limit', parseInt(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mặc định: 200 để tính SMA200</span>
                        </div>
                        <div>
                          <label className="form-label">Thời gian Cache SMA200 (ms)</label>
                          <input
                            id="input-sma-ttl"
                            type="number"
                            className="form-input"
                            value={formData?.binance_api?.sma200_cache_ttl_ms ?? 21600000}
                            onChange={(e) => handleNestedConfigChange('binance_api', 'sma200_cache_ttl_ms', parseInt(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mặc định 6 tiếng = 21600000 ms</span>
                        </div>
                        <div>
                          <label className="form-label">Giá Bitcoin Fallback nếu lỗi Binance (USD)</label>
                          <input
                            id="input-sma-fallback"
                            type="number"
                            className="form-input"
                            value={formData?.binance_api?.sma200_fallback_price ?? 60000}
                            onChange={(e) => handleNestedConfigChange('binance_api', 'sma200_fallback_price', parseFloat(e.target.value))}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Giá dùng tạm khi không lấy được giá từ Binance</span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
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
                      setActiveTab('trading');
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

        {/* TAB 3: WALLET CONNECT */}
        {activeTab === 'wallet' && (
          <div className="tab-content" style={{ maxWidth: '600px', margin: '0 auto' }}>
            <div className="web3-wallet-premium-card">
              <div className="web3-card-chip"></div>
              <div className="web3-card-header">
                <div>
                  <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-neon-blue)', marginBottom: '4px' }}>
                    VÍ WEB3 EXTENSION
                  </h2>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                    Kết nối qua ví trình duyệt để thực hiện giao dịch ví thật của bạn
                  </p>
                </div>
                <Wallet className="text-neon-blue" size={32} />
              </div>

              {walletAddress ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginTop: '20px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', background: 'rgba(0, 255, 87, 0.05)', border: '1px solid rgba(0, 255, 87, 0.2)', borderRadius: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="wallet-status-dot connected"></span>
                      <span style={{ fontWeight: 700, color: 'var(--color-neon-green)', fontSize: '0.85rem' }}>ĐÃ LIÊN KẾT VÍ CHROME</span>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{walletNetwork}</span>
                  </div>

                  <div style={{ padding: '16px', background: 'rgba(0, 0, 0, 0.2)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>ĐỊA CHỈ VÍ</span>
                      <button
                        onClick={copyAddressToClipboard}
                        style={{ background: 'none', border: 'none', color: 'var(--color-neon-blue)', cursor: 'pointer', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        {copySuccess ? <span className="copy-success-tooltip">ĐÃ COPY!</span> : 'Copy địa chỉ'}
                      </button>
                    </div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>
                      {walletAddress}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div style={{ padding: '16px', background: 'rgba(255, 255, 255, 0.01)', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>SỐ DƯ VÍ</span>
                      <div style={{ fontSize: '1.5rem', fontWeight: 850, fontFamily: 'var(--font-mono)', color: 'var(--color-neon-green)', marginTop: '4px' }}>
                        {walletBalance} ETH
                      </div>
                    </div>

                    <div style={{ padding: '16px', background: 'rgba(255, 255, 255, 0.01)', borderRadius: '10px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                      <a
                        href={`https://basescan.org/address/${walletAddress}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          textDecoration: 'none',
                          color: 'var(--text-primary)',
                          fontWeight: 600,
                          fontSize: '0.85rem',
                          padding: '10px',
                          background: 'rgba(255,255,255,0.03)',
                          border: '1px solid var(--border-color)',
                          borderRadius: '8px',
                          transition: 'all 0.2s'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--color-neon-blue)'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-color)'}
                      >
                        Xem BaseScan <ExternalLink size={14} className="text-neon-blue" />
                      </a>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setWalletAddress('');
                      setWalletBalance('0.00');
                      setWalletNetwork('');
                    }}
                    className="btn btn-danger"
                    style={{ width: '100%', padding: '12px', fontSize: '0.9rem', borderRadius: '10px', marginTop: '10px' }}
                  >
                    Ngắt kết nối ví
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', alignItems: 'center', padding: '30px 10px', textAlign: 'center' }}>
                  <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(0, 242, 254, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(0, 242, 254, 0.2)', marginBottom: '10px' }}>
                    <Wallet size={28} className="text-neon-blue" />
                  </div>

                  <div>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '6px', color: '#fff' }}>Chưa kết nối ví Chrome Extension</h3>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', maxWidth: '400px' }}>
                      Kết nối ví cá nhân của bạn để bot có thể kiểm soát các hoạt động on-chain một cách an toàn và quản trị trực tiếp từ giao diện.
                    </p>
                  </div>

                  <button
                    id="btn-connect-wallet-action"
                    onClick={connectWallet}
                    disabled={isWalletConnecting}
                    className="btn btn-primary"
                    style={{ padding: '12px 24px', fontSize: '1rem', marginTop: '10px', width: '100%', borderRadius: '10px' }}
                  >
                    {isWalletConnecting ? 'Đang kết nối...' : 'Kết nối ví Web3 Extension'}
                  </button>

                  <div style={{ marginTop: '20px', padding: '14px', background: 'rgba(255,255,255,0.01)', borderRadius: '10px', border: '1px solid var(--border-color)', fontSize: '0.8rem', textAlign: 'left', width: '100%' }}>
                    <h4 style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}><Info size={14} /> Hướng dẫn tích hợp ví:</h4>
                    <ol style={{ paddingLeft: '20px', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <li>Cài đặt extension ví Web3 (ví dụ: <a href="https://metamask.io" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-neon-blue)', textDecoration: 'none' }}>MetaMask</a> hoặc <a href="https://rabby.io" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-neon-blue)', textDecoration: 'none' }}>Rabby Wallet</a>) trên trình duyệt Chrome.</li>
                      <li>Nhấn nút **"Kết nối ví Web3 Extension"** ở trên để kích hoạt cửa sổ pop-up của ví.</li>
                      <li>Chọn tài khoản và xác nhận kết nối. Chuyển sang mạng **Base Mainnet** để kiểm tra số dư và bắt đầu quản lý.</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: TRANSACTION STATISTICS */}
        {activeTab === 'stats' && (
          <div className="tab-content" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* STATS FILTERS BAR */}
            <div className="stats-filters-bar">
              <div className="stats-date-inputs">
                <div className="stats-date-group">
                  <label htmlFor="start-date-picker">Từ ngày:</label>
                  <input
                    id="start-date-picker"
                    type="date"
                    className="stats-date-input"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setQuickFilter('');
                    }}
                  />
                </div>
                <div className="stats-date-group">
                  <label htmlFor="end-date-picker">Đến ngày:</label>
                  <input
                    id="end-date-picker"
                    type="date"
                    className="stats-date-input"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setQuickFilter('');
                    }}
                  />
                </div>
              </div>

              <div className="stats-quick-filters">
                <button
                  type="button"
                  className={`stats-quick-btn ${quickFilter === 'all' ? 'active' : ''}`}
                  onClick={() => applyQuickFilter('all')}
                >
                  Tất cả lịch sử
                </button>
                <button
                  type="button"
                  className={`stats-quick-btn ${quickFilter === 'today' ? 'active' : ''}`}
                  onClick={() => applyQuickFilter('today')}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  className={`stats-quick-btn ${quickFilter === '7days' ? 'active' : ''}`}
                  onClick={() => applyQuickFilter('7days')}
                >
                  7 ngày qua
                </button>
                <button
                  type="button"
                  className={`stats-quick-btn ${quickFilter === '30days' ? 'active' : ''}`}
                  onClick={() => applyQuickFilter('30days')}
                >
                  30 ngày qua
                </button>
              </div>
            </div>

            {/* STATS KEY METRICS GRID */}
            {(() => {
              const filteredTrades = state && state.history
                ? state.history.filter(t => isTradeInDateRange(t.timestamp))
                : [];
              const allCycles = getMatchedGridCycles();
              const filteredCycles = allCycles.filter(c => isTradeInDateRange(c.realizationTime));

              const successTrades = filteredTrades.filter(t => t.status === 'SUCCESS');
              const successBuyCount = successTrades.filter(t => t.type === 'BUY').length;
              const successSellCount = successTrades.filter(t => t.type === 'SELL').length;

              const totalBuyVolume = successTrades
                .filter(t => t.type === 'BUY')
                .reduce((sum, t) => sum + t.amountUsdc, 0);

              const totalSellVolume = successTrades
                .filter(t => t.type === 'SELL')
                .reduce((sum, t) => sum + t.amountUsdc, 0);

              const totalVolume = totalBuyVolume + totalSellVolume;

              const realizedProfit = filteredCycles.reduce((sum, c) => sum + c.profitUsdc, 0);
              const completedGridRounds = filteredCycles.length;

              const winRate = filteredTrades.length > 0
                ? (successTrades.length / filteredTrades.length) * 100
                : 0;

              // Generate daily points for the chart
              const getChartData = () => {
                const dailyMap: { [date: string]: { profit: number; volume: number } } = {};
                const datesList: string[] = [];
                const today = new Date();

                if (startDate || endDate) {
                  const start = startDate ? new Date(startDate) : new Date(today.getTime() - 7 * 24 * 3600 * 1000);
                  const end = endDate ? new Date(endDate) : today;
                  const diffDays = Math.ceil((end.getTime() - start.getTime()) / (24 * 3600 * 1000));
                  const startDay = diffDays > 14 ? new Date(end.getTime() - 14 * 24 * 3600 * 1000) : start;

                  for (let d = new Date(startDay); d <= end; d.setDate(d.getDate() + 1)) {
                    const dStr = d.toLocaleDateString('vi-VN', { month: 'numeric', day: 'numeric' });
                    dailyMap[dStr] = { profit: 0, volume: 0 };
                    datesList.push(dStr);
                  }
                } else {
                  for (let i = 6; i >= 0; i--) {
                    const d = new Date(today.getTime() - i * 24 * 3600 * 1000);
                    const dStr = d.toLocaleDateString('vi-VN', { month: 'numeric', day: 'numeric' });
                    dailyMap[dStr] = { profit: 0, volume: 0 };
                    datesList.push(dStr);
                  }
                }

                filteredCycles.forEach(c => {
                  const cDateStr = new Date(c.realizationTime).toLocaleDateString('vi-VN', { month: 'numeric', day: 'numeric' });
                  if (dailyMap[cDateStr] !== undefined) {
                    dailyMap[cDateStr].profit += c.profitUsdc;
                  }
                });

                successTrades.forEach(t => {
                  const tDateStr = new Date(t.timestamp).toLocaleDateString('vi-VN', { month: 'numeric', day: 'numeric' });
                  if (dailyMap[tDateStr] !== undefined) {
                    dailyMap[tDateStr].volume += t.amountUsdc;
                  }
                });

                return datesList.map(date => ({
                  date,
                  profit: dailyMap[date].profit,
                  volume: dailyMap[date].volume,
                }));
              };

              const chartData = getChartData();
              const hasTrades = filteredTrades.length > 0;

              return (
                <>
                  <div className="stats-grid">
                    {/* Realized Profit Card */}
                    <div className="stats-card profit">
                      <div className="stats-card-label" style={{ color: 'var(--color-neon-green)' }}>
                        <TrendingUp size={14} /> Lợi nhuận thực tế
                      </div>
                      <div className="stats-card-value" style={{ color: 'var(--color-neon-green)' }}>
                        +${realizedProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </div>
                      <div className="stats-card-subtext">
                        <span>Đã chốt: <strong>{completedGridRounds}</strong> vòng lưới</span>
                      </div>
                    </div>

                    {/* Win Rate Card */}
                    <div className="stats-card winrate">
                      <div className="stats-card-label" style={{ color: 'var(--color-neon-yellow)' }}>
                        <Shield size={14} /> Hiệu suất tỉ lệ lệnh
                      </div>
                      <div className="stats-card-value" style={{ color: 'var(--color-neon-yellow)' }}>
                        {winRate.toFixed(1)}%
                      </div>
                      <div className="stats-card-subtext">
                        <span>Lệnh thành công: <strong>{successTrades.length}</strong> / {filteredTrades.length}</span>
                      </div>
                    </div>

                    {/* Volume Card */}
                    <div className="stats-card volume">
                      <div className="stats-card-label" style={{ color: 'var(--color-neon-blue)' }}>
                        <Activity size={14} /> Tổng Volume giao dịch
                      </div>
                      <div className="stats-card-value" style={{ color: 'var(--color-neon-blue)' }}>
                        ${totalVolume.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </div>
                      <div className="stats-card-subtext">
                        <span>🟢 Mua: ${totalBuyVolume.toFixed(0)} | 🔵 Bán: ${totalSellVolume.toFixed(0)}</span>
                      </div>
                    </div>

                    {/* Trades Count Card */}
                    <div className="stats-card trades">
                      <div className="stats-card-label" style={{ color: '#4facfe' }}>
                        <History size={14} /> Chi tiết lệnh khớp
                      </div>
                      <div className="stats-card-value" style={{ color: '#4facfe' }}>
                        {successTrades.length} Lệnh
                      </div>
                      <div className="stats-card-subtext">
                        <span>MUA: <strong>{successBuyCount}</strong> | BÁN chốt lời: <strong>{successSellCount}</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* CHART CARD */}
                  <div className="stats-chart-card">
                    <div className="stats-chart-header">
                      <div>
                        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>Biểu đồ tăng trưởng hàng ngày</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '2px' }}>
                          Thống kê cột lợi nhuận (USDC) và đường volume giao dịch (USDC) theo từng ngày.
                        </p>
                      </div>
                      <div className="chart-legend">
                        <div className="chart-legend-item">
                          <span className="chart-legend-color" style={{ background: 'var(--color-neon-green)' }}></span>
                          <span>Lợi nhuận chốt lưới</span>
                        </div>
                        <div className="chart-legend-item">
                          <span className="chart-legend-color" style={{ background: 'var(--color-neon-blue)' }}></span>
                          <span>Volume giao dịch</span>
                        </div>
                      </div>
                    </div>

                    <div className="stats-chart-container">
                      {hasTrades ? (
                        (() => {
                          const svgWidth = 600;
                          const svgHeight = 240;
                          const paddingLeft = 50;
                          const paddingRight = 50;
                          const paddingTop = 20;
                          const paddingBottom = 30;
                          const chartWidth = svgWidth - paddingLeft - paddingRight;
                          const chartHeight = svgHeight - paddingTop - paddingBottom;

                          const maxProfit = Math.max(...chartData.map(d => d.profit), 1);
                          const maxVolume = Math.max(...chartData.map(d => d.volume), 10);
                          const colWidth = chartWidth / chartData.length;

                          return (
                            <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="chart-svg-wrapper">
                              <defs>
                                <linearGradient id="profit-gradient" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="var(--color-neon-green)" stopOpacity="0.8" />
                                  <stop offset="100%" stopColor="var(--color-neon-green)" stopOpacity="0.15" />
                                </linearGradient>
                              </defs>

                              {/* Grid lines */}
                              <line x1={paddingLeft} y1={paddingTop} x2={svgWidth - paddingRight} y2={paddingTop} className="chart-grid-line" />
                              <line x1={paddingLeft} y1={paddingTop + chartHeight / 2} x2={svgWidth - paddingRight} y2={paddingTop + chartHeight / 2} className="chart-grid-line" />
                              <line x1={paddingLeft} y1={paddingTop + chartHeight} x2={svgWidth - paddingRight} y2={paddingTop + chartHeight} className="chart-axis-line" />

                              {/* Left Y Labels (Profit) */}
                              <text x={paddingLeft - 10} y={paddingTop + 4} textAnchor="end" className="chart-text" style={{ fill: 'var(--color-neon-green)' }}>
                                ${maxProfit.toFixed(1)}
                              </text>
                              <text x={paddingLeft - 10} y={paddingTop + chartHeight / 2 + 4} textAnchor="end" className="chart-text" style={{ fill: 'var(--color-neon-green)' }}>
                                ${(maxProfit / 2).toFixed(1)}
                              </text>
                              <text x={paddingLeft - 10} y={paddingTop + chartHeight + 4} textAnchor="end" className="chart-text">
                                $0
                              </text>

                              {/* Right Y Labels (Volume) */}
                              <text x={svgWidth - paddingRight + 10} y={paddingTop + 4} textAnchor="start" className="chart-text" style={{ fill: 'var(--color-neon-blue)' }}>
                                ${maxVolume.toFixed(0)}
                              </text>
                              <text x={svgWidth - paddingRight + 10} y={paddingTop + chartHeight / 2 + 4} textAnchor="start" className="chart-text" style={{ fill: 'var(--color-neon-blue)' }}>
                                ${(maxVolume / 2).toFixed(0)}
                              </text>
                              <text x={svgWidth - paddingRight + 10} y={paddingTop + chartHeight + 4} textAnchor="start" className="chart-text">
                                $0
                              </text>

                              {/* Bars for Profit */}
                              {chartData.map((item, idx) => {
                                const barW = colWidth * 0.45;
                                const barH = (item.profit / maxProfit) * chartHeight;
                                const barX = paddingLeft + idx * colWidth + (colWidth - barW) / 2;
                                const barY = paddingTop + chartHeight - barH;

                                return item.profit > 0 ? (
                                  <rect
                                    key={`bar-${idx}`}
                                    x={barX}
                                    y={barY}
                                    width={barW}
                                    height={barH}
                                    rx="4"
                                    className="chart-bar-profit"
                                  >
                                    <title>{`Ngày ${item.date} | Lợi nhuận chốt: +$${item.profit.toFixed(2)} USDC`}</title>
                                  </rect>
                                ) : null;
                              })}

                              {/* Polyline for Volume */}
                              {(() => {
                                const points = chartData.map((item, idx) => {
                                  const x = paddingLeft + idx * colWidth + colWidth / 2;
                                  const y = paddingTop + chartHeight - (item.volume / maxVolume) * chartHeight;
                                  return `${x},${y}`;
                                }).join(' ');

                                return chartData.some(d => d.volume > 0) ? (
                                  <polyline
                                    points={points}
                                    className="chart-line-volume"
                                  />
                                ) : null;
                              })()}

                              {/* Volume Dots */}
                              {chartData.map((item, idx) => {
                                const cx = paddingLeft + idx * colWidth + colWidth / 2;
                                const cy = paddingTop + chartHeight - (item.volume / maxVolume) * chartHeight;

                                return item.volume > 0 ? (
                                  <circle
                                    key={`dot-${idx}`}
                                    cx={cx}
                                    cy={cy}
                                    r="4"
                                    className="chart-dot-volume"
                                  >
                                    <title>{`Ngày ${item.date} | Volume giao dịch: $${item.volume.toFixed(2)} USDC`}</title>
                                  </circle>
                                ) : null;
                              })}

                              {/* X Axis Labels */}
                              {chartData.map((item, idx) => {
                                const cx = paddingLeft + idx * colWidth + colWidth / 2;
                                return (
                                  <text
                                    key={`x-lbl-${idx}`}
                                    x={cx}
                                    y={svgHeight - 8}
                                    textAnchor="middle"
                                    className="chart-text"
                                  >
                                    {item.date}
                                  </text>
                                );
                              })}
                            </svg>
                          );
                        })()
                      ) : (
                        <div className="chart-empty-state">
                          <Activity size={32} />
                          <span>Không có dữ liệu giao dịch trong khoảng thời gian này để vẽ biểu đồ.</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* DETAILS TABLE CARD */}
                  <div className="glass-panel">
                    <h3 style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                      <History size={16} className="text-neon-blue" /> Lịch sử chi tiết trong khoảng lọc ({filteredTrades.length} lệnh)
                    </h3>

                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            <th style={{ padding: '12px 8px' }}>Thời gian</th>
                            <th style={{ padding: '12px 8px' }}>Tầng</th>
                            <th style={{ padding: '12px 8px' }}>Loại lệnh</th>
                            <th style={{ padding: '12px 8px' }}>Giá khớp</th>
                            <th style={{ padding: '12px 8px' }}>Giá trị USDC</th>
                            <th style={{ padding: '12px 8px' }}>Lượng WBTC</th>
                            <th style={{ padding: '12px 8px' }}>Trạng thái</th>
                            <th style={{ padding: '12px 8px' }}>Giao dịch</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTrades.length > 0 ? (
                            filteredTrades.map((log) => (
                              <tr
                                key={log.id}
                                style={{
                                  borderBottom: '1px solid rgba(255,255,255,0.03)',
                                  fontSize: '0.85rem',
                                  transition: 'background 0.2s',
                                }}
                              >
                                <td style={{ padding: '12px 8px', color: 'var(--text-secondary)' }}>
                                  {new Date(log.timestamp).toLocaleString('vi-VN')}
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
                                    {log.type === 'BUY' ? 'MUA' : 'BÁN chốt lời'}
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
                                  {log.txHash && log.txHash !== '0xmanual-tp-entry' ? (
                                    <a
                                      href={`https://basescan.org/tx/${log.txHash}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: 'var(--color-neon-blue)', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                                    >
                                      BaseScan <ExternalLink size={12} />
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
                                Không tìm thấy lệnh nào khớp điều kiện lọc.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
}

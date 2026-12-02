import '@testing-library/jest-dom';
import { vi } from 'vitest';
import '../components/ai/features/__tests__/matchers/customMatchers';
// 初始化 i18n（zh-CN 默认），使组件内 useTranslation 的文案断言在测试中解析为真实翻译而非 key
import '@/i18n';

// jsdom 原生不支持 IndexedDB，而 operationLogger / localStorageService / persistentStore
// 等模块在加载或调用时会访问 indexedDB。引入 fake-indexeddb（真实的内存实现，行业标准做法），
// 避免“indexedDB is not defined”导致的未处理 rejection 与测试挂起。
import 'fake-indexeddb/auto';

// 定义全局变量
const globalAny = globalThis as unknown as Record<string, unknown>;
globalAny.window = globalAny.window || {};
globalAny.navigator = globalAny.navigator || {};
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
globalAny.requestAnimationFrame = (callback: Function) => setTimeout(callback, 0);
globalAny.cancelAnimationFrame = (id: number) => clearTimeout(id);
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
globalAny.requestIdleCallback = (callback: Function) => setTimeout(callback, 0);
globalAny.cancelIdleCallback = (id: number) => clearTimeout(id);

// 直接在 window 对象上定义，确保 axe-core 能找到
if (typeof window !== 'undefined') {
  const testWindow = window as unknown as Window & {
    requestIdleCallback: (callback: () => void) => number;
    cancelIdleCallback: (id: number) => void;
  };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  testWindow.requestIdleCallback = (callback: Function) => setTimeout(callback, 0);
  testWindow.cancelIdleCallback = (id: number) => clearTimeout(id);
}

// 添加 TextEncoder 定义
if (typeof TextEncoder === 'undefined') {
  globalAny.TextEncoder = class {
    encode(input: string) {
      const result = new Uint8Array(input.length);
      for (let i = 0; i < input.length; i++) {
        result[i] = input.charCodeAt(i);
      }
      return result;
    }
  };
  globalAny.TextDecoder = class {
    decode(input: Uint8Array) {
      return String.fromCharCode(...input);
    }
  };
}

// jsdom 未实现 matchMedia，Modal/Drawer 等组件会调用它。用【普通函数】而非 vi.fn()：
// vi.fn() 会被测试里的 vi.resetAllMocks()/clearAllMocks() 清空 implementation，
// 导致 window.matchMedia(query) 返回 undefined、组件读 .matches 时崩溃
// （RetailProductDetailModal/Modal 等的「18 个测试失败」即此根因）。普通函数不受 mock 重置影响。
if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

window.alert = vi.fn();
window.confirm = vi.fn(() => true);

// Mock URL.createObjectURL and URL.revokeObjectURL for testing
if (typeof URL.createObjectURL === 'undefined') {
  URL.createObjectURL = vi.fn().mockReturnValue('blob://test-url');
  URL.revokeObjectURL = vi.fn();
} else {
  vi.mocked(URL.createObjectURL).mockReturnValue('blob://test-url');
  vi.mocked(URL.revokeObjectURL).mockImplementation(() => {});
}

// recharts 的 ResponsiveContainer 依赖 ResizeObserver，jsdom 未实现，需全局 mock
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverMock {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
}

// jsdom 未实现 scrollIntoView，消息列表等组件会调用它，提供空实现避免测试报错
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {};
}

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    useLocation: () => ({ pathname: '/', search: '', hash: '', state: null }),
    Link: ({ children }: { children: React.ReactNode }) => children,
  };
});

vi.mock('@use-gesture/react', () => ({
  useSwipeable: () => () => ({}),
  useLongPress: () => () => ({}),
}));

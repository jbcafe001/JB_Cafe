import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useCafe } from '../../context/CafeContext';
import { Table, MenuItemCategory, OrderItem, PaymentMethod } from '../../types';
import {
  Search,
  Plus,
  Minus,
  Send,
  X,
  CheckCircle2,
  FileText,
  ShoppingBag,
  ArrowLeft,
  QrCode,
  Banknote,
  CreditCard,
  Coffee,
  Sparkles,
  User,
  Printer,
  Download,
  Wifi,
  Package,
  Map as MapIcon,
  Grid,
  Utensils,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { useModalClose } from '../../hooks/useModalClose';
import { formatLocalDateStr } from '../../utils/dateUtils';
import { getMenuItemImage, getCategoryImageUrl } from '../../utils/menuImages';
import { downloadKotPdf, printKotTicket, KotData } from '../../utils/kotGenerator';
import { sendKotToWifiPrinter, isMobileOrTabletDevice } from '../../utils/wifiPrint';
import { SeatMap } from '../common/SeatMap';
import { WaiterHeader } from './WaiterHeader';

interface WaiterOrderTakingProps {
  table?: Table | null;
  onBack?: () => void;
  onOrderSent: () => void;
  selectedBrand?: 'JB Cafe' | 'KUNAFA';
  showWaiterHeader?: boolean;
  onNavigateToOrders?: () => void;
}

const PARCEL_VIRTUAL_TABLE: Table = {
  id: 'parcel',
  number: 'Parcel',
  name: 'Parcel',
  seats: 0,
  status: 'available',
};

const CATEGORIES: MenuItemCategory[] = [
  'All',
  'Tea & Coffee',
  'Snacks',
  'Sandwich',
  'Burger',
  'Garlic Bread',
  'Pizza',
  'Hot Dog',
  'Frankie',
  'Maggi',
  'Pasta',
  'French Fries',
  'Starter',
  'Noodles',
  'Mocktail',
  'Soup',
  'Rice',
  'Shake',
  'Cold Coffee',
  'Soft Drink',
  'Sizzling Brownie',
  'Cheesecake',
  'Cookie Tin',
  'Coffee Tiramisu',
  'Kunafa',
  'Dessert Can',
  'Chocolate Bowl',
  'Baklava',
  'Kunafa Cheese Bomb',
  'Bombolinis',
  'Chocolate Bar',
];

const KUNAFA_CATEGORIES: Exclude<MenuItemCategory, 'All'>[] = [
  'Sizzling Brownie',
  'Cheesecake',
  'Cookie Tin',
  'Coffee Tiramisu',
  'Kunafa',
  'Dessert Can',
  'Chocolate Bowl',
  'Baklava',
  'Kunafa Cheese Bomb',
  'Bombolinis',
  'Chocolate Bar',
];

export const WaiterOrderTaking: React.FC<WaiterOrderTakingProps> = ({
  table = null,
  onBack,
  onOrderSent,
  selectedBrand = 'JB Cafe',
  showWaiterHeader = false,
  onNavigateToOrders,
}) => {
  const { menuItems, tables, orders, createOrder, currentUser, stockItems, settings, markOrderPrinted } = useCafe();

  const [selectedTable, setSelectedTable] = useState<Table | null>(table);
  const [showTablePickerModal, setShowTablePickerModal] = useState(false);
  const [returnToReviewOnPick, setReturnToReviewOnPick] = useState(false);
  const [tablePickerView, setTablePickerView] = useState<'map' | 'grid'>('map');
  const [selectedCategory, setSelectedCategory] = useState<Exclude<MenuItemCategory, 'All'> | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const listScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  }, [selectedCategory]);
  const [cart, setCart] = useState<Record<string, OrderItem>>({});
  const [customerName, setCustomerName] = useState('');
  const [customerNameError, setCustomerNameError] = useState(false);
  const [notes, setNotes] = useState('');
  const [isParcel, setIsParcel] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);

  useEffect(() => {
    setSelectedTable(table || null);
  }, [table]);

  const activeTable = selectedTable;
  const readyOrders = useMemo(
    () => orders.filter((o) => o.status === 'ready' && !(o.items.length > 0 && o.items.every((i) => i.served))),
    [orders]
  );
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [cashTendered, setCashTendered] = useState<number | ''>('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [lastKotData, setLastKotData] = useState<KotData | null>(null);
  const [autoPrintKot, setAutoPrintKot] = useState<boolean>(() => {
    const saved = localStorage.getItem('jb_cafe_auto_print');
    // Default ON for single-tablet POS direct printing unless explicitly turned OFF
    return saved !== 'false';
  });

  // Available items for the selected brand
  const availableBrandItems = useMemo(() => {
    const isKunafa = selectedBrand === 'KUNAFA';
    return menuItems.filter((item) => {
      if (!item.available) return false;
      const isItemKunafa = item.brand === 'KUNAFA' || KUNAFA_CATEGORIES.includes(item.category as any);
      return isKunafa ? isItemKunafa : !isItemKunafa;
    });
  }, [menuItems, selectedBrand]);

  // Dynamically compute categories (excluding 'All') and item counts for the selected brand
  const categoryCards = useMemo(() => {
    const isKunafa = selectedBrand === 'KUNAFA';
    const counts = new Map<string, number>();
    availableBrandItems.forEach((item) => {
      counts.set(item.category, (counts.get(item.category) || 0) + 1);
    });

    const masterList = isKunafa
      ? KUNAFA_CATEGORIES
      : CATEGORIES.filter((c): c is Exclude<MenuItemCategory, 'All'> => c !== 'All' && !KUNAFA_CATEGORIES.includes(c as any));

    const categoriesToShow =
      counts.size > 0
        ? masterList.filter((c) => (counts.get(c) || 0) > 0)
        : masterList;

    return categoriesToShow.map((cat) => ({
      category: cat,
      count: counts.get(cat) || 0,
      image: getCategoryImageUrl(cat),
    }));
  }, [availableBrandItems, selectedBrand]);

  // Count of cart items per category for badges on category square boxes
  const cartQtyByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    (Object.values(cart) as OrderItem[]).forEach((cartItem) => {
      const mi = menuItems.find((m) => m.id === cartItem.menuItemId || m.name === cartItem.name);
      if (mi?.category) {
        map[mi.category] = (map[mi.category] || 0) + cartItem.quantity;
      }
    });
    return map;
  }, [cart, menuItems]);

  // Calculate how much of each stock item is currently reserved in the cart
  const usedStockMap = useMemo(() => {
    const map: Record<string, number> = {};
    (Object.values(cart) as OrderItem[]).forEach((cartItem) => {
      const menuItem = menuItems.find(m => m.id === cartItem.menuItemId || m.name === cartItem.name);
      if (menuItem && menuItem.ingredients) {
        menuItem.ingredients.forEach(ing => {
          map[ing.stockItemId] = (map[ing.stockItemId] || 0) + (ing.amount * cartItem.quantity);
        });
      }
    });
    return map;
  }, [cart, menuItems]);

  const getAdditionalAvailable = (menuItem: typeof menuItems[0]) => {
    if (!menuItem.ingredients || menuItem.ingredients.length === 0) return null;
    
    let maxQty = Infinity;
    for (const ing of menuItem.ingredients) {
      const stock = stockItems.find((s) => s.id === ing.stockItemId);
      if (!stock || ing.amount <= 0) return 0;
      
      const usedAmount = usedStockMap[ing.stockItemId] || 0;
      const remainingStock = Math.max(0, stock.available - usedAmount);
      
      const possible = Math.floor(remainingStock / ing.amount);
      if (possible < maxQty) maxQty = possible;
    }
    return maxQty === Infinity ? null : maxQty;
  };
  const closeTablePicker = () => {
    setShowTablePickerModal(false);
    if (selectedTable?.id === 'parcel') {
      setIsParcel(true);
    }
  };

  useModalClose(() => {
    if (showPaymentModal) setShowPaymentModal(false);
    else if (showReviewModal) setShowReviewModal(false);
    else if (showTablePickerModal) closeTablePicker();
  }, showReviewModal || showPaymentModal || showTablePickerModal);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const isShowingItems = selectedCategory !== null || trimmedSearch.length > 0;

  // Filter items strictly by selected brand, selected category (if any), and search query
  const filteredItems = availableBrandItems.filter((item) => {
    const matchesCategory =
      selectedCategory === null || item.category === selectedCategory;
    const matchesSearch =
      trimmedSearch === '' || item.name.toLowerCase().includes(trimmedSearch);
    return matchesCategory && matchesSearch;
  });

  // Cart helper functions
  const handleAddItem = (itemId: string, name: string, price: number) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (existing) {
        return {
          ...prev,
          [itemId]: { ...existing, quantity: existing.quantity + 1 },
        };
      }
      return {
        ...prev,
        [itemId]: { menuItemId: itemId, name, price, quantity: 1, served: false },
      };
    });
  };

  const handleDecreaseItem = (itemId: string) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      if (existing.quantity <= 1) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return {
        ...prev,
        [itemId]: { ...existing, quantity: existing.quantity - 1 },
      };
    });
  };

  const handleItemNoteChange = (itemId: string, noteValue: string) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      return {
        ...prev,
        [itemId]: { ...existing, notes: noteValue },
      };
    });
  };

  const cartItemsList: OrderItem[] = Object.values(cart);
  const totalItemCount = cartItemsList.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cartItemsList.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const openTablePicker = (returnToReview: boolean) => {
    setReturnToReviewOnPick(returnToReview);
    setShowReviewModal(false);
    setShowTablePickerModal(true);
  };

  const handleOpenCartFlow = () => {
    if (cartItemsList.length === 0) return;
    if (!activeTable) {
      openTablePicker(true);
    } else {
      setShowReviewModal(true);
    }
  };

  const handlePickTable = (picked: Table, asParcel: boolean = false) => {
    const prevAutoGuest = selectedTable ? `${selectedTable.name} Guest` : '';
    setSelectedTable(picked);
    setIsParcel(asParcel);
    if (prevAutoGuest && customerName.trim() === prevAutoGuest) {
      setCustomerName(`${picked.name} Guest`);
    }
    setShowTablePickerModal(false);
    if (returnToReviewOnPick) {
      setShowReviewModal(true);
    }
  };

  const handleReviewConfirm = () => {
    if (!activeTable || (!isParcel && activeTable.id === 'parcel')) {
      openTablePicker(true);
      return;
    }
    const resolvedName = customerName.trim() || `${activeTable.name} Guest`;
    setCustomerName(resolvedName);
    setCustomerNameError(false);
    setShowReviewModal(false);
    setShowPaymentModal(true);
    setCashTendered(subtotal);
  };

  const handleSendToKitchen = () => {
    if (cartItemsList.length === 0 || !activeTable) return;
    const resolvedCustomer = customerName.trim() || `${activeTable.name} Guest`;

    const normalizedCartItems: OrderItem[] = cartItemsList.map((item) => {
      const trimmedNote = item.notes?.trim();
      if (trimmedNote) {
        return { ...item, notes: trimmedNote };
      }
      const { notes: _unused, ...rest } = item;
      return rest;
    });

    // Always create a new order instead of appending
    const created = createOrder({
      tableId: activeTable.id,
      items: normalizedCartItems,
      customerName: resolvedCustomer,
      notes: notes.trim() ? notes.trim() : undefined,
      isParcel: isParcel || undefined,
      waiterId: currentUser?.id,
      waiterName: currentUser?.name,
      paymentMethod,
    });

    // Auto-save KOT PDF for kitchen printer/records
    const firstOrder = Array.isArray(created) ? created[0] : created;
    const orderNum = Array.isArray(created)
      ? created.map((o) => o.orderNumber.replace('#', '')).join(', ')
      : firstOrder?.orderNumber?.replace('#', '');

    const kotData: KotData = {
      orderNumber: orderNum,
      tableName: activeTable.name,
      customerName: resolvedCustomer,
      waiterName: currentUser?.name,
      items: normalizedCartItems,
      notes: notes.trim() ? notes.trim() : undefined,
      isParcel: isParcel || undefined,
      paymentMethod,
      brand: selectedBrand,
      date: firstOrder?.date || formatLocalDateStr(new Date()),
      time: firstOrder?.createdAt,
    };

    setLastKotData(kotData);

    const createdList = Array.isArray(created) ? created : [created];
    const effectiveMode = settings?.printerMode || 'tablet_mobile';

    // 1. If Direct Thermal Print toggle is ON, fire RawBT SYNCHRONOUSLY FIRST on button tap
    // (before PDF download or modal transition so Android Chrome/HyperOS never blocks the print intent)
    if (autoPrintKot) {
      createdList.forEach((ord) => ord?.id && markOrderPrinted(ord.id));

      sendKotToWifiPrinter(
        kotData,
        settings?.printBridgeUrl,
        settings?.printerIp,
        settings?.printerPort,
        {
          printerMode: effectiveMode,
          allowRawBtDeepLink: true,
        }
      )
        .then((res) => {
          if (!res.success && res.fallbackToBrowser) {
            printKotTicket(kotData);
          }
        })
        .catch(() => {});
    } else if (!isMobileOrTabletDevice() && settings?.printerIp && effectiveMode === 'pc_bridge') {
      // Desktop PC Bridge mode (silent)
      sendKotToWifiPrinter(
        kotData,
        settings.printBridgeUrl,
        settings.printerIp,
        settings.printerPort,
        { printerMode: 'pc_bridge' }
      ).catch((err) => {
        console.warn('TVS RP 3230 printer bridge unreachable:', err);
      });
    }

    setShowPaymentModal(false);
    setIsSuccess(true);
    setTimeout(() => {
      onOrderSent();
    }, 2400);
  };

  const currentCash = typeof cashTendered === 'number' ? cashTendered : 0;
  const changeToReturn = currentCash - subtotal;

  if (isSuccess) {
    return (
      <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-6 sm:p-8 min-h-0 text-center bg-white rounded-2xl shadow-sm border border-stone-100">
        <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4 animate-bounce">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-xl font-bold text-stone-900">Order Sent to Kitchen!</h2>
        <p className="text-sm text-stone-500 mt-1">
          {activeTable?.name || 'Order'} • {totalItemCount} items (₹{subtotal}){isParcel ? ' • PARCEL' : ''}
        </p>

        <div className="mt-4 flex flex-col items-center gap-2">
          {settings?.printerIp && (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-50 text-amber-900 text-xs font-bold rounded-full border border-amber-200 shadow-2xs">
              <Wifi className="w-3.5 h-3.5 text-amber-600" />
              KOT Sent to TVS RP 3230 Printer ({settings.printerIp})
            </span>
          )}

          {lastKotData && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
              <button
                type="button"
                onClick={() => {
                  sendKotToWifiPrinter(
                    lastKotData,
                    settings?.printBridgeUrl,
                    settings?.printerIp,
                    settings?.printerPort,
                    {
                      printerMode: settings?.printerMode || 'tablet_mobile',
                      allowRawBtDeepLink: true,
                    }
                  )
                    .then((res) => {
                      if (!res.success && res.fallbackToBrowser) {
                        printKotTicket(lastKotData);
                      }
                    })
                    .catch(() => printKotTicket(lastKotData));
                }}
                className="px-3.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl border border-stone-300 flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-stone-600" />
                Print KOT Ticket
              </button>
              <button
                type="button"
                onClick={() => downloadKotPdf(lastKotData, false)}
                className="px-3.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl border border-stone-300 flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-stone-600" />
                Download KOT PDF
              </button>
            </div>
          )}
        </div>

        <span className="inline-block mt-3 px-3 py-1 bg-amber-50 text-amber-800 text-xs font-semibold rounded-full border border-amber-200">
          KOT printed & ready for table
        </span>

        <button
          onClick={onOrderSent}
          className="mt-6 px-6 py-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl transition-all active:scale-95 cursor-pointer"
        >
          {showWaiterHeader ? 'View Active Orders' : 'Return to Tables'}
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F8F6F0] relative min-h-0 overflow-hidden">
      {showWaiterHeader && (
        <div className="px-2.5 sm:px-4 pt-2.5 sm:pt-4 bg-[#F9F8F6] shrink-0 [&>div]:mb-0">
          <WaiterHeader />
        </div>
      )}

      {showWaiterHeader && readyOrders.length > 0 && (
        <div className="mx-3 mt-1.5 mb-1 shrink-0 bg-emerald-600 text-white rounded-xl px-3 py-2 shadow-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
            <span className="text-xs font-extrabold truncate">
              {readyOrders.length} {readyOrders.length === 1 ? 'Order' : 'Orders'} Ready to Serve!
            </span>
          </div>
          {onNavigateToOrders && (
            <button
              type="button"
              onClick={onNavigateToOrders}
              className="text-[11px] bg-white text-emerald-900 hover:bg-emerald-50 px-2.5 py-1 rounded-lg font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Utensils className="w-3 h-3 text-emerald-600" />
              <span>Serve</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Top Header */}
      <div className="bg-white border-b border-stone-200/80 px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between shrink-0 z-10 shadow-xs">
        <div className="flex items-center space-x-2">
          {(selectedCategory !== null || onBack) && (
            <button
              onClick={() => {
                if (selectedCategory !== null) {
                  setSelectedCategory(null);
                } else {
                  onBack?.();
                }
              }}
              className="p-1.5 -ml-1 text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <span className="font-extrabold text-stone-900 text-base">
                {activeTable ? activeTable.name : 'Take Order'}
              </span>
              {activeTable && activeTable.seats > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-medium">
                  {activeTable.seats} Guests
                </span>
              )}
              {activeTable && (
                <button
                  type="button"
                  onClick={() => openTablePicker(false)}
                  className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  title="Change selected seat / table"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Change Seat</span>
                </button>
              )}
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                selectedBrand === 'KUNAFA'
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-orange-50 text-orange-800 border-orange-200'
              }`}>
                {selectedBrand === 'KUNAFA' ? 'Kunafa' : 'JB Cafe'}
              </span>
            </div>
            <p className="text-[11px] text-stone-500">
              {selectedCategory
                ? `Category: ${selectedCategory}`
                : activeTable
                ? 'Select a category to add items'
                : 'Select food items first, then choose seating'}
            </p>
          </div>
        </div>

        {totalItemCount > 0 && (
          <button
            onClick={handleOpenCartFlow}
            className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg flex items-center space-x-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-amber-600" />
            <span>{totalItemCount} items</span>
          </button>
        )}
      </div>

      {/* Search Bar & Category Breadcrumb */}
      <div className="p-3 bg-white border-b border-stone-100 space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${selectedBrand === 'KUNAFA' ? 'kunafa, cheesecake...' : 'cappuccino, sandwich...'}`}
            className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs sm:text-sm text-stone-800 placeholder-stone-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700 cursor-pointer"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {selectedCategory !== null && (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-700" />
              <span>All Categories</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-white border border-stone-200 p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
                <img
                  src={getCategoryImageUrl(selectedCategory)}
                  alt={selectedCategory}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <span className="font-extrabold text-stone-900 text-xs sm:text-sm truncate">
                {selectedCategory}
              </span>
              <span className="text-[11px] text-stone-500 font-semibold shrink-0">
                ({filteredItems.length})
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Category Square Grid OR Selected Category / Search Item List */}
      <div ref={listScrollRef} className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 pb-6 sm:pb-8">
        {!isShowingItems ? (
          categoryCards.length === 0 ? (
            <div className="text-center py-12 text-stone-400">
              <p className="text-sm">No categories available.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
              {categoryCards.map(({ category, count, image }) => {
                const inCartQty = cartQtyByCategory[category] || 0;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className="group relative aspect-square bg-white border border-stone-200/90 hover:border-amber-400 rounded-2xl p-3 flex flex-col items-center justify-between shadow-xs hover:shadow-md transition-all active:scale-95 cursor-pointer text-center overflow-hidden"
                  >
                    {inCartQty > 0 && (
                      <span className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-black shadow-xs">
                        {inCartQty}
                      </span>
                    )}

                    <div className="w-full flex-1 min-h-0 flex items-center justify-center p-1.5 sm:p-2 bg-stone-50/70 rounded-xl border border-stone-100 overflow-hidden">
                      <img
                        src={image}
                        alt={category}
                        className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                        loading="lazy"
                      />
                    </div>

                    <div className="pt-2 w-full shrink-0">
                      <h3 className="font-extrabold text-stone-900 text-xs sm:text-sm leading-tight truncate">
                        {category}
                      </h3>
                      <p className="text-[10px] sm:text-[11px] text-stone-500 font-semibold mt-0.5">
                        {count} {count === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-12 text-stone-400 space-y-2">
            <p className="text-sm">No items found.</p>
            {selectedCategory !== null && trimmedSearch && (
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="px-3.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer"
              >
                Search across all categories
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredItems.map((item) => {
              const currentQty = cart[item.id]?.quantity || 0;
              const additionalAvailable = getAdditionalAvailable(item);
              const isOutOfStock = additionalAvailable !== null && additionalAvailable <= 0 && currentQty === 0;
              const canAddMore = additionalAvailable === null || additionalAvailable > 0;

              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-xl p-3 flex items-center justify-between transition-shadow gap-3 ${isOutOfStock ? 'border-red-200 bg-red-50/30 opacity-75' : 'border-stone-200/80 shadow-xs hover:shadow-sm'}`}
                >
                  {/* Item category image with uniform pure white background */}
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white border border-stone-200/80 p-1 shrink-0 flex items-center justify-center shadow-2xs overflow-hidden">
                    <img
                      src={getMenuItemImage(item)}
                      alt={item.name}
                      className="max-h-full max-w-full object-contain"
                      loading="lazy"
                    />
                  </div>

                  <div className="pr-2 flex-1 min-w-0">
                    <h4 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                      {item.name}
                    </h4>
                    <p className="text-xs text-stone-500 line-clamp-1">{item.description}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="font-bold text-amber-700 text-sm inline-block">
                        ₹{item.price}
                      </span>
                      {additionalAvailable !== null && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-sm font-bold ${additionalAvailable > 0 ? 'bg-amber-100 text-amber-800' : currentQty > 0 ? 'bg-orange-100 text-orange-800' : 'bg-red-100 text-red-800'}`}>
                          {additionalAvailable > 0 ? `${additionalAvailable} more available` : currentQty > 0 ? 'Limit Reached' : 'Out of stock'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Instant Quantity Tap Controls */}
                  <div>
                    {currentQty === 0 ? (
                      <button
                        id={`add-btn-${item.id}`}
                        disabled={!canAddMore}
                        onClick={() => handleAddItem(item.id, item.name, item.price)}
                        className={`w-10 h-10 rounded-xl border font-bold flex items-center justify-center transition-colors shadow-xs ${!canAddMore ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed' : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-300 active:scale-95'}`}
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    ) : (
                      <div className="flex items-center space-x-1.5 bg-stone-100 p-1 rounded-xl border border-stone-200">
                        <button
                          onClick={() => handleDecreaseItem(item.id)}
                          className="w-8 h-8 rounded-lg bg-white text-stone-700 hover:bg-stone-50 flex items-center justify-center shadow-xs font-bold active:scale-95"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-6 text-center font-bold text-stone-900 text-sm">
                          {currentQty}
                        </span>
                        <button
                          disabled={!canAddMore}
                          onClick={() => handleAddItem(item.id, item.name, item.price)}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shadow-xs font-bold ${!canAddMore ? 'bg-stone-200 text-stone-400 cursor-not-allowed' : 'bg-amber-600 hover:bg-amber-700 text-white active:scale-95'}`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {totalItemCount > 0 && (
        <div className="shrink-0 z-20 bg-gradient-to-r from-amber-50 via-[#FFFDF7] to-orange-50 border-t border-amber-200/90 text-stone-900 px-3.5 sm:px-5 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
          <div className="max-w-4xl mx-auto flex items-center justify-between">
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-black text-lg text-stone-900">₹{subtotal}</span>
                <span className="text-xs text-amber-900 bg-amber-100/80 border border-amber-200 px-2 py-0.5 rounded-md font-bold">
                  {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-[11px] text-amber-800 font-bold">
                  {activeTable ? `Ready for ${activeTable.name}` : 'Next: Select table / seat'}
                </p>
                {activeTable && (
                  <button
                    type="button"
                    onClick={() => openTablePicker(false)}
                    className="text-[10px] font-extrabold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <span>Change</span>
                  </button>
                )}
              </div>
            </div>

            <button
              id="view-order-cart-btn"
              onClick={handleOpenCartFlow}
              className="px-5 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-bold rounded-xl text-sm shadow-md transition-all flex items-center space-x-1.5 active:scale-95 cursor-pointer"
            >
              <span>{activeTable ? 'View Order' : 'Select Seat'}</span>
              <Send className="w-4 h-4 text-amber-200" />
            </button>
          </div>
        </div>
      )}

      {/* Table / Seating Picker Modal (Food-First Step 2) */}
      {showTablePickerModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeTablePicker}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-4 border-b border-amber-200/70 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-amber-50 via-[#FAF7F2] to-orange-50/80">
              <div>
                <h3 className="font-extrabold text-stone-900 text-base">
                  Where is the customer sitting?
                </h3>
                <p className="text-xs text-stone-500">
                  Select a table / seat ({totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} • ₹{subtotal})
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded-xl border border-stone-200 overflow-hidden shadow-xs bg-white">
                  <button
                    type="button"
                    onClick={() => setTablePickerView('map')}
                    className={`px-3 py-1.5 flex items-center gap-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      tablePickerView === 'map'
                        ? 'bg-stone-900 text-white'
                        : 'bg-white text-stone-500 hover:bg-stone-50'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Seat Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setTablePickerView('grid')}
                    className={`px-3 py-1.5 flex items-center gap-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      tablePickerView === 'grid'
                        ? 'bg-stone-900 text-white'
                        : 'bg-white text-stone-500 hover:bg-stone-50'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    Grid
                  </button>
                </div>

                <button
                  type="button"
                  onClick={closeTablePicker}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Quick Parcel (No Table) Option */}
            <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-stone-600 font-semibold">
                Tap any table below, or choose direct takeaway:
              </span>
              <button
                type="button"
                onClick={() => handlePickTable(PARCEL_VIRTUAL_TABLE, true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold shadow-xs transition-all active:scale-95 cursor-pointer ${
                  activeTable?.id === 'parcel' ? 'ring-2 ring-amber-500 ring-offset-1' : ''
                }`}
              >
                <Package className="w-3.5 h-3.5 text-amber-400" />
                <span>Parcel / Takeaway (No Table)</span>
              </button>
            </div>

            {/* Seat Map / Grid Body */}
            <div className="p-3 sm:p-4 overflow-y-auto flex-1 bg-[#FAF8F4]">
              {tablePickerView === 'map' ? (
                <div className="bg-white border border-stone-200/80 rounded-2xl p-2 sm:p-3 shadow-2xs">
                  <SeatMap
                    tables={tables}
                    onTableClick={(tbl) => handlePickTable(tbl, false)}
                    interactive={true}
                    selectedTableId={activeTable?.id}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                  {tables.map((t) => {
                    const isAvailable = t.status === 'available';
                    const isSelected = activeTable?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handlePickTable(t, false)}
                        className={`p-3 rounded-2xl border text-left transition-all active:scale-95 cursor-pointer shadow-2xs ${
                          isAvailable
                            ? 'bg-emerald-50/60 hover:bg-emerald-100/70 border-emerald-300'
                            : 'bg-amber-50/70 hover:bg-amber-100/70 border-amber-300'
                        } ${isSelected ? 'ring-2 ring-amber-600 ring-offset-1' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-black text-stone-900 text-sm">{t.name}</span>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isAvailable ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                        </div>
                        <p className="text-[10px] font-semibold text-stone-500 mt-1">
                          {isAvailable ? 'Available' : 'Occupied'} • {t.seats} Seats
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Order Review & Send to Kitchen Modal */}
      {showReviewModal && activeTable && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowReviewModal(false)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-200" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="p-4 border-b border-amber-200/70 flex items-center justify-between bg-gradient-to-r from-amber-50 via-[#FAF7F2] to-orange-50/80">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-extrabold text-stone-900 text-base">{activeTable.name} — Order Review</h3>
                  <button
                    type="button"
                    onClick={() => openTablePicker(true)}
                    className="text-[11px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2.5 py-0.5 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Change Seat</span>
                  </button>
                </div>
                <p className="text-xs text-stone-500">Confirm items before sending to kitchen</p>
              </div>
              <button
                onClick={() => setShowReviewModal(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer Details & Notes (Top, always visible even with many items) */}
            <div className="p-3.5 sm:p-4 bg-stone-50/90 border-b border-stone-200 space-y-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-amber-600" />
                    <span>Customer Name</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerName(`${activeTable.name} Guest`);
                      setCustomerNameError(false);
                    }}
                    className="text-[10px] font-bold text-amber-700 hover:text-amber-900 bg-amber-100/70 hover:bg-amber-100 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                  >
                    + Quick &quot;{activeTable.name} Guest&quot;
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (customerNameError) setCustomerNameError(false);
                    }}
                    placeholder={`e.g. Miren Savani (or leave blank for ${activeTable.name} Guest)`}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs sm:text-sm text-stone-900 placeholder-stone-400 focus:outline-hidden focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all font-medium shadow-2xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-600 mb-1 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-stone-400" />
                  <span>Kitchen Notes / Instructions (Optional)</span>
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Less sugar, extra spicy, warm milk..."
                  className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-800 placeholder-stone-400 focus:outline-hidden focus:border-amber-500 focus:ring-1 focus:ring-amber-500 shadow-2xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 bg-white border border-stone-200 rounded-xl p-1.5 shadow-2xs">
                <span className="text-xs font-bold text-stone-700 pl-1.5 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-amber-600" />
                  <span>Order Type</span>
                </span>
                <div className="flex items-center bg-stone-100 p-0.5 rounded-lg border border-stone-200/80">
                  <button
                    type="button"
                    onClick={() => {
                      if (isParcel || activeTable.id === 'parcel') {
                        setIsParcel(false);
                        openTablePicker(true);
                      } else {
                        setIsParcel(false);
                      }
                    }}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                      !isParcel
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500 hover:text-stone-700'
                    }`}
                  >
                    Dine-In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const prevAutoGuest = selectedTable ? `${selectedTable.name} Guest` : '';
                      setSelectedTable(PARCEL_VIRTUAL_TABLE);
                      setIsParcel(true);
                      if (prevAutoGuest && customerName.trim() === prevAutoGuest) {
                        setCustomerName('Parcel Guest');
                      }
                    }}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                      isParcel
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-stone-500 hover:text-stone-700'
                    }`}
                  >
                    Parcel
                  </button>
                </div>
              </div>
            </div>

            {/* Items List */}
            <div className="p-4 overflow-y-auto divide-y divide-stone-100 flex-1 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400 pb-1">
                Ordered Items ({totalItemCount})
              </div>
              {cartItemsList.map((item) => (
                <div key={item.menuItemId} className="pt-2.5 pb-0.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-bold text-stone-800 text-sm">{item.name}</span>
                      <div className="text-xs text-stone-500">
                        ₹{item.price} × {item.quantity}
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <span className="font-bold text-stone-900 text-sm">
                        ₹{item.price * item.quantity}
                      </span>
                      <div className="flex items-center space-x-1 bg-stone-100 p-0.5 rounded-lg border border-stone-200">
                        <button
                          onClick={() => handleDecreaseItem(item.menuItemId)}
                          className="w-6 h-6 rounded bg-white text-stone-700 flex items-center justify-center text-xs hover:bg-stone-50 transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-5 text-center font-bold text-xs">{item.quantity}</span>
                        <button
                          onClick={() => handleAddItem(item.menuItemId, item.name, item.price)}
                          className="w-6 h-6 rounded bg-amber-600 text-white flex items-center justify-center text-xs hover:bg-amber-700 transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="relative flex items-center">
                    <FileText className="w-3 h-3 text-stone-400 absolute left-2.5 pointer-events-none" />
                    <input
                      type="text"
                      value={item.notes || ''}
                      onChange={(e) => handleItemNoteChange(item.menuItemId, e.target.value)}
                      placeholder={`Note for ${item.name} (optional)...`}
                      className="w-full pl-7 pr-7 py-1 bg-stone-50 border border-stone-200 rounded-lg text-[11px] text-stone-800 placeholder-stone-400 focus:outline-hidden focus:bg-white focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors"
                    />
                    {item.notes && (
                      <button
                        type="button"
                        onClick={() => handleItemNoteChange(item.menuItemId, '')}
                        className="absolute right-2 text-stone-400 hover:text-stone-600 cursor-pointer"
                        title="Clear item note"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Modal Actions */}
            <div className="p-4 bg-stone-50 border-t border-stone-200 space-y-2.5">
              <div className="flex justify-between items-center text-sm px-1">
                <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                  Total Due ({totalItemCount} Items)
                </span>
                <span className="text-lg font-black text-amber-700">₹{subtotal}</span>
              </div>
              <button
                id="send-to-kitchen-primary-btn"
                onClick={handleReviewConfirm}
                className="w-full py-3.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-xl text-base shadow-lg shadow-amber-600/30 flex items-center justify-center space-x-2 transition-all active:scale-95 cursor-pointer"
              >
                <CreditCard className="w-5 h-5" />
                <span>PROCEED TO PAYMENT</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowPaymentModal(false)}>
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-200" onClick={e => e.stopPropagation()}>
            <div className="p-4 sm:p-5 border-b border-amber-200/70 flex items-center justify-between bg-gradient-to-r from-amber-50 via-[#FAF7F2] to-orange-50/80">
              <div>
                <h3 className="font-black text-stone-900 text-lg">
                  Collect Payment
                </h3>
                <p className="text-xs text-stone-500 font-mono">
                  {activeTable?.name || 'Order'}{customerName ? ` • Customer: ${customerName}` : ''}{isParcel ? ' • PARCEL' : ''}
                </p>
              </div>
              <button
                onClick={() => setShowPaymentModal(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs sm:text-sm">
              <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200/80 flex justify-between items-center">
                <div>
                  <span className="text-xs text-stone-500 font-bold block uppercase">Total Due</span>
                  <span className="text-2xl font-black text-stone-900">
                    ₹{subtotal}
                  </span>
                </div>
              </div>

              {/* Mode */}
              <div>
                <label className="block text-xs font-bold text-stone-600 uppercase tracking-wider mb-2">
                  Payment Mode
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('upi')}
                    className={`p-3 rounded-2xl border flex flex-col items-center justify-center transition-all ${
                      paymentMethod === 'upi'
                        ? 'border-teal-300 bg-teal-50 text-teal-950 ring-2 ring-teal-500/20 shadow-xs'
                        : 'border-stone-200 text-stone-600 bg-white'
                    }`}
                  >
                    <QrCode className="w-5 h-5 text-teal-600 mb-1" />
                    <span className="font-extrabold text-xs">UPI</span>
                    <span className="text-[10px] text-stone-400">QR Code</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`p-3 rounded-2xl border flex flex-col items-center justify-center transition-all ${
                      paymentMethod === 'cash'
                        ? 'border-orange-300 bg-orange-50 text-orange-950 ring-2 ring-orange-500/20 shadow-xs'
                        : 'border-stone-200 text-stone-600 bg-white'
                    }`}
                  >
                    <Banknote className="w-5 h-5 text-orange-600 mb-1" />
                    <span className="font-extrabold text-xs">Cash</span>
                    <span className="text-[10px] text-stone-400">Cash Box</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`p-3 rounded-2xl border flex flex-col items-center justify-center transition-all ${
                      paymentMethod === 'card'
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-500/20 shadow-xs'
                        : 'border-stone-200 text-stone-600 bg-white'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 text-indigo-600 mb-1" />
                    <span className="font-extrabold text-xs">Card</span>
                    <span className="text-[10px] text-stone-400">POS Swipe</span>
                  </button>
                </div>
              </div>

              {paymentMethod === 'cash' && (
                <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-600">Cash Received:</span>
                    <input
                      type="number"
                      value={cashTendered}
                      onChange={(e) =>
                        setCashTendered(e.target.value === '' ? '' : Number(e.target.value))
                      }
                      className="w-28 px-2.5 py-1 text-right bg-white border border-stone-300 rounded-lg text-sm font-bold font-mono"
                    />
                  </div>
                  <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-600">Change:</span>
                    <span
                      className={`font-black font-mono text-sm ${
                        changeToReturn >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {changeToReturn >= 0 ? `₹${changeToReturn}` : `Short ₹${Math.abs(changeToReturn)}`}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-stone-50 border-t border-stone-200">
              <div className="flex items-center justify-between px-3 py-2 bg-white rounded-xl mb-3 border border-stone-200">
                <div className="flex items-center space-x-2">
                  <Printer className="w-4 h-4 text-stone-600" />
                  <div>
                    <span className="text-xs font-bold text-stone-800 block">Direct Thermal Print</span>
                    <span className="text-[10px] text-stone-500 block">Print directly on TVS RP 3230 (Mobile RawBT / Browser)</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPrintKot}
                    onChange={(e) => {
                      setAutoPrintKot(e.target.checked);
                      localStorage.setItem('jb_cafe_auto_print', e.target.checked ? 'true' : 'false');
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              <button
                onClick={handleSendToKitchen}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm shadow-md flex items-center justify-center space-x-2 transition-all active:scale-95 cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>CONFIRM PAYMENT & SEND TO KITCHEN</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

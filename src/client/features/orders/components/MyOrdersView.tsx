import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Search, AlertCircle, ShoppingBag, ShieldCheck, Check, Send } from 'lucide-react';
import { t } from '@client/i18n/index';
import { usePageTitle } from '@client/lib/usePageTitle';
import { getStatusStyles } from '@shared/constants/orderStatus';
import { OrderStatus } from '@shared/types';
import { BUSINESS_INFO } from '../../../../shared/constants/index';
import { useMyOrders } from '../hooks/useMyOrders';

interface FrontendOrder {
  id: string;
  clientName: string;
  email: string;
  cakeType: string;
  eventDate: string;
  status: OrderStatus;
  stepNum: number; // 1 to 5 steps
  tierCount: number;
  flavor: string;
  amount: string;
  rawPrice?: number;
  depositRequired?: number;
  depositAmount?: number;
  remainingBalance?: number;
  paymentStatus?: string;
  depositPaymentMethod?: string | null;
  depositReference?: string | null;
  bakerNote?: string | null;
  details: string;
  timeline: { title: string; date: string; description: string; done: boolean }[];
}

interface MyOrdersViewProps {
  currentUser: {
    id: string;
    email?: string;
    name: string;
    role: string;
  };
}

export default function MyOrdersView({ currentUser }: MyOrdersViewProps) {
  usePageTitle("My Orders");
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<FrontendOrder | null>(null);
  const [searchError, setSearchError] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [depositMethod, setDepositMethod] = useState<'telebirr' | 'cbe'>('telebirr');
  const [depositRef, setDepositRef] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);
  
  const { requests, refetch, acceptPrice, submitDepositProof } = useMyOrders();

  useEffect(() => {
    if (currentUser) {
      refetch();
    }
  }, [currentUser, refetch]);

  const liveOrders: FrontendOrder[] = requests.map((item: any) => {
    const numTiers = Number(item.tierCount) || 1;
    const price = item.finalPrice ?? item.price ?? 0;
    const amountEtb = price ? `${price.toLocaleString()} ETB` : 'Pending Price';
    const depositRequired = price ? Math.round(price * 0.4) : 0;
    
    const stepMap: Record<string, number> = {
      Received: 1,
      Designing: 2,
      Priced: 2,
      Confirmed: 3,
      InProgress: 4,
      Ready: 5,
      Completed: 5,
      Cancelled: 0,
    };
    const stepNumber = stepMap[item.status] ?? 1;

    return {
      id: item.id || `FB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      clientName: item.contactName || 'Valued Client',
      email: item.contactEmail || '',
      cakeType: `${item.eventType || 'Custom Celebration'} Cake`,
      eventDate: item.eventDate || item.deliveryDate || 'TBD',
      status: (item.status as OrderStatus) || 'Received',
      stepNum: stepNumber,
      tierCount: numTiers,
      flavor: item.flavor || 'Custom Assortment',
      amount: amountEtb,
      rawPrice: price,
      depositRequired,
      depositAmount: item.depositAmount ?? 0,
      remainingBalance: item.remainingBalance ?? 0,
      paymentStatus: item.paymentStatus ?? 'unpaid',
      depositPaymentMethod: item.depositPaymentMethod ?? null,
      depositReference: item.depositReference ?? null,
      bakerNote: item.bakerNote || null,
      details: item.designStyle || 'Custom cake studio creation requested.',
      timeline: [
        { title: 'Inquiry Received', date: item.requestDate || 'Just Now', description: 'Your request has been filed in Yodit\'s review queue!', done: true },
        { title: 'Aesthetic Concept Design', date: 'Studio Stage', description: 'Yodit reviews your specs to draft a visual layout.', done: stepNumber >= 2 },
        { title: 'Price Confirmed', date: 'Booking Confirmed', description: 'After confirming the quoted price, Yodit will begin crafting your cake.', done: stepNumber >= 3 },
        { title: 'Baking & Handcrafting Artistry', date: 'Active Phase', description: 'Oven baking and intricate hand-sculpted marzipan artwork.', done: stepNumber >= 4 },
        { title: 'Secure Event Pickup', date: item.eventDate || item.deliveryDate || 'TBD', description: `Safe hand-off at ${BUSINESS_INFO.location.name} coordinates.`, done: stepNumber >= 5 }
      ]
    };
  });

  const handleSearch = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSearchError(false);
    
    if (!searchQuery.trim()) {
      setSelectedOrder(null);
      return;
    }

    const trimmed = searchQuery.trim().toLowerCase();
    const found = liveOrders.find(
      (ord) =>
        ord.id.toLowerCase().includes(trimmed) ||
        ord.clientName.toLowerCase().includes(trimmed) ||
        ord.email.toLowerCase().includes(trimmed)
    );

    if (found) {
      setSelectedOrder(found);
    } else {
      setSelectedOrder(null);
      setSearchError(true);
    }
  };

  return (
    <div className="bg-lux-cream/30 dark:bg-stone-900/10 min-h-screen py-16 px-4 sm:px-6">
      {/* Visual Title Header */}
      <div className="max-w-6xl mx-auto mb-16 text-center">
        <span className="text-[10px] uppercase tracking-[0.3em] text-lux-gold font-mono block mb-2 font-bold">{t('order.orderMonitor')}</span>
        <h1 className="text-4xl font-serif text-warm-950 dark:text-stone-100 font-medium italic">{t('order.orderUpdates')}</h1>
        <p className="text-xs text-stone-500 dark:text-stone-400 font-light mt-2 max-w-lg mx-auto font-sans">
          {t('order.orderMonitorDesc')}
        </p>
        <div className="h-[2px] w-12 bg-lux-gold mx-auto mt-4" />
      </div>

      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Search & Overview List - left */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-stone-950 p-6 border border-stone-200/60 dark:border-stone-850 rounded-xs shadow-xs space-y-4 text-left">
            <h3 className="font-serif text-base text-stone-900 dark:text-stone-100 font-medium">{t('order.orderId')}</h3>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 font-light font-sans">
              {t('order.enterOrderId')}
            </p>

            <form onSubmit={handleSearch} className="flex gap-2 font-sans" id="order-search-form">
              <div className="relative flex-grow">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                <input
                  type="text"
                  placeholder={t('order.searchOrderPlaceholder')}
                  aria-label={t('order.searchOrderPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 focus:outline-none focus:ring-1 focus:ring-lux-gold focus:border-lux-gold pl-9 pr-3 py-3 text-xs text-stone-850 dark:text-stone-100 placeholder-stone-400 rounded-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-3 bg-stone-900 dark:bg-stone-800 hover:bg-lux-gold text-white hover:text-stone-950 dark:hover:text-stone-950 font-mono text-[10px] uppercase font-bold tracking-wider rounded-sm transition-colors cursor-pointer"
              >
                {t('common.track')}
              </button>
            </form>

            {searchError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-400 text-[11px] rounded-xs font-sans flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{t('order.noOrderMatches')}</span>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-stone-950 p-6 border border-stone-200/60 dark:border-stone-850 rounded-xs shadow-xs space-y-4 text-left">
            <div className="flex justify-between items-center pb-2 border-b border-stone-100 dark:border-stone-850">
              <h3 className="font-serif text-sm text-stone-900 dark:text-stone-100 font-medium">{t('order.sampleOrdersList')}</h3>
              <span className="text-[9px] uppercase tracking-wider font-mono text-lux-gold bg-lux-gold/15 py-0.5 px-2 font-bold rounded-xs">
                {t('common.sandbox')}
              </span>
            </div>

            <div className="space-y-3.5 max-h-[360px] overflow-y-auto pr-1">
              {liveOrders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => { setSelectedOrder(ord); setSearchError(false); }}
                  className={`p-3.5 rounded-sm border transition-all cursor-pointer text-left w-full text-left ${
                    selectedOrder?.id === ord.id
                      ? 'bg-lux-cream/20 dark:bg-stone-900/40 border-lux-gold/60 shadow-xs'
                      : 'bg-stone-50/50 dark:bg-stone-900/20 hover:bg-stone-50 dark:hover:bg-stone-900/65 border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="font-mono text-[11px] font-semibold text-stone-900 dark:text-stone-100">{ord.id}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono uppercase font-bold border ${getStatusStyles(ord.status)}`}>
                      {ord.status}
                    </span>
                  </div>
                  <h4 className="font-serif text-sm text-stone-800 dark:text-stone-200 font-medium">{ord.clientName}</h4>
                  <div className="flex justify-between items-center text-[10px] text-stone-500 dark:text-stone-400 mt-1 font-sans font-light">
                    <span>{ord.cakeType} ({ord.tierCount} Tiers)</span>
                    <span className="font-mono">{ord.eventDate}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Selected Order Tracking Detail Stage - right */}
        <div className="lg:col-span-7">
          {selectedOrder ? (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="bg-white dark:bg-stone-950 border border-stone-200/70 dark:border-stone-850 shadow-sm rounded-xs overflow-hidden"
            >
              {/* Gold status bar */}
              <div className="h-1 bg-lux-gold w-full" />
              
              <div className="p-6 sm:p-8 space-y-6">
                {/* Header Profile */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 dark:border-stone-800 pb-5">
                  <div className="text-left">
                    <span className="text-[9px] uppercase tracking-widest font-mono text-lux-gold bg-stone-900/90 px-2 py-0.5 rounded-xs font-bold inline-block mb-1">
                      {t('order.orderDetailsLabel')}
                    </span>
                    <h2 className="font-serif text-xl font-medium text-stone-900 dark:text-stone-100">{selectedOrder.clientName}</h2>
                    <p className="text-[10px] text-stone-500 dark:text-stone-400 font-mono mt-1">{selectedOrder.id} • {selectedOrder.email}</p>
                  </div>
                  <div className="sm:text-right text-left">
                    <span className="text-[10px] uppercase tracking-wider text-stone-400 dark:text-stone-500 block font-mono">{t('order.orderProgressTracker')}</span>
                    <span className={`inline-block px-3 py-1 rounded-full text-[10px] font-mono uppercase font-bold border mt-1.5 ${getStatusStyles(selectedOrder.status)}`}>
                      {selectedOrder.status}
                    </span>
                  </div>
                </div>

                {/* Cake Configuration Matrix */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-stone-50 dark:bg-stone-900/40 p-4 border border-stone-200/60 dark:border-stone-850 rounded-sm text-left">
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-stone-400 dark:text-stone-500 font-mono block">{t('order.cakeDesignLabel')}</span>
                    <span className="text-xs text-stone-800 dark:text-stone-200 font-semibold">{selectedOrder.cakeType}</span>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-stone-400 dark:text-stone-500 font-mono block">{t('order.cakeSizeLabel')}</span>
                    <span className="text-xs text-stone-800 dark:text-stone-200 font-semibold">{selectedOrder.tierCount} Tiers</span>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-stone-400 dark:text-stone-500 font-mono block">{t('order.cakeFlavorLabel')}</span>
                    <span className="text-xs text-stone-800 dark:text-stone-200 font-semibold">{selectedOrder.flavor}</span>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-stone-400 dark:text-stone-500 font-mono block">{t('order.ourPriceLabel')}</span>
                    <span className="text-xs text-lux-gold font-semibold font-mono">{selectedOrder.amount}</span>
                  </div>
                </div>

                {/* Quoted Price Acceptance Banner */}
                {selectedOrder.status === 'Priced' && (
                  <div className="p-4 bg-lux-gold/10 border border-lux-gold/30 rounded-xs space-y-3 text-left">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-lux-gold block mb-0.5">
                          Quotation Ready
                        </span>
                        <p className="text-xs text-stone-850 dark:text-stone-200 font-medium">
                          Yodit has quoted <span className="font-bold text-lux-gold">{selectedOrder.amount}</span> for your celebration cake.
                          {selectedOrder.depositRequired ? (
                            <span className="block text-[11px] text-stone-600 dark:text-stone-300 font-mono mt-0.5">
                              40% Deposit to Confirm: <b>{selectedOrder.depositRequired.toLocaleString()} ETB</b> (Remaining paid at pickup)
                            </span>
                          ) : null}
                        </p>
                        <div className="mt-2 text-[11px] text-stone-600 dark:text-stone-300 font-mono bg-stone-100 dark:bg-stone-900/60 p-2.5 rounded-sm border border-stone-200 dark:border-stone-800 space-y-1">
                          <div className="font-semibold text-stone-800 dark:text-stone-200 uppercase tracking-wider text-[10px]">Payment Methods (40% Deposit):</div>
                          <div>• Telebirr: <span className="font-bold text-lux-gold select-all">0952047442</span> (Flavour Bites / Yodit Ashenafi)</div>
                          <div>• CBE: <span className="font-bold text-lux-gold select-all">1000624893751</span> (Yodit Ashenafi)</div>
                        </div>
                        {selectedOrder.bakerNote && (
                          <p className="text-[11px] text-stone-600 dark:text-stone-300 italic mt-1 font-serif">
                            Note from Yodit: &ldquo;{selectedOrder.bakerNote}&rdquo;
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={`${BUSINESS_INFO.social.telegram.link}?start=order_${selectedOrder.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-mono text-xs uppercase tracking-wider font-semibold rounded-sm border border-stone-300 dark:border-stone-700 transition-colors inline-flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5 text-[#229ED9]" />
                          Discuss on Telegram
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            setAcceptingId(selectedOrder.id);
                            try {
                              const ok = await acceptPrice(selectedOrder.id);
                              if (ok) {
                                setSelectedOrder((prev) => (prev ? { ...prev, status: 'Confirmed', stepNum: 3 } : null));
                              }
                            } finally {
                              setAcceptingId(null);
                            }
                          }}
                          disabled={acceptingId === selectedOrder.id}
                          className="px-4 py-2 bg-stone-900 hover:bg-lux-gold text-white hover:text-stone-950 font-mono text-xs uppercase tracking-wider font-bold rounded-sm border border-stone-800 hover:border-lux-gold transition-colors shrink-0 disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {acceptingId === selectedOrder.id ? 'Confirming...' : 'Accept Quoted Price'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Deposit Payment & Verification Banner */}
                {selectedOrder.status !== 'Priced' &&
                  selectedOrder.status !== 'Received' &&
                  selectedOrder.status !== 'Designing' &&
                  selectedOrder.status !== 'Cancelled' &&
                  (selectedOrder.rawPrice ?? 0) > 0 && (
                    <div className="p-4 bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-xs space-y-3 text-left">
                      {selectedOrder.paymentStatus === 'partial' || selectedOrder.paymentStatus === 'paid' ? (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-emerald-600 dark:text-emerald-400 block">
                              40% Deposit Verified
                            </span>
                            <p className="text-xs text-stone-700 dark:text-stone-300 mt-0.5">
                              Paid: <b>{(selectedOrder.depositAmount || selectedOrder.depositRequired || 0).toLocaleString()} ETB</b> · Remaining at pickup:{' '}
                              <b>{(selectedOrder.remainingBalance ?? 0).toLocaleString()} ETB</b>
                            </p>
                          </div>
                          <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-lux-gold block mb-0.5">
                              40% Deposit Required ({(selectedOrder.depositRequired ?? 0).toLocaleString()} ETB)
                            </span>
                            <p className="text-xs text-stone-600 dark:text-stone-300">
                              Transfer your 40% deposit via Telebirr (<span className="font-mono font-bold select-all">0952047442</span>) or CBE (<span className="font-mono font-bold select-all">1000624893751</span>), then submit your transaction reference below so Yodit can verify and start baking.
                            </p>
                          </div>

                          {selectedOrder.depositReference ? (
                            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xs text-[11px] font-mono text-amber-800 dark:text-amber-200">
                              Submitted ({(selectedOrder.depositPaymentMethod || '').toUpperCase()}): <b>{selectedOrder.depositReference}</b> — awaiting verification by Yodit.
                            </div>
                          ) : (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!depositRef.trim()) return;
                                setSubmittingProof(true);
                                try {
                                  const ok = await submitDepositProof(selectedOrder.id, {
                                    paymentMethod: depositMethod,
                                    reference: depositRef.trim(),
                                  });
                                  if (ok) {
                                    setSelectedOrder((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            depositPaymentMethod: depositMethod,
                                            depositReference: depositRef.trim(),
                                          }
                                        : null,
                                    );
                                    setDepositRef('');
                                  }
                                } finally {
                                  setSubmittingProof(false);
                                }
                              }}
                              className="flex flex-col sm:flex-row gap-2"
                            >
                              <select
                                aria-label="Payment method"
                                value={depositMethod}
                                onChange={(e) => setDepositMethod(e.target.value as 'telebirr' | 'cbe')}
                                className="px-2.5 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 text-xs font-mono rounded-sm text-stone-800 dark:text-stone-200"
                              >
                                <option value="telebirr">Telebirr</option>
                                <option value="cbe">CBE</option>
                              </select>
                              <input
                                type="text"
                                required
                                minLength={3}
                                placeholder="Transaction ref (e.g. TXN123456)"
                                value={depositRef}
                                onChange={(e) => setDepositRef(e.target.value)}
                                className="flex-1 px-3 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 text-xs font-mono rounded-sm text-stone-800 dark:text-stone-200"
                              />
                              <button
                                type="submit"
                                disabled={submittingProof || depositRef.trim().length < 3}
                                className="px-4 py-2 bg-stone-900 hover:bg-lux-gold text-white hover:text-stone-950 font-mono text-xs uppercase tracking-wider font-bold rounded-sm transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                              >
                                {submittingProof ? 'Sending...' : 'Submit Reference'}
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                {/* Design Narrative details */}
                <div className="space-y-1.5 text-left">
                  <span className="text-[9px] uppercase tracking-[0.15em] text-stone-400 dark:text-stone-400 font-mono font-semibold block">{t('order.designDetailsSheet')}</span>
                  <p className="text-xs text-stone-650 dark:text-stone-300 font-light leading-relaxed font-sans">{selectedOrder.details}</p>
                </div>

                {/* Visual Blueprint Steps Map - Accordion timeline */}
                <div className="space-y-4 pt-4 border-t border-stone-100 dark:border-stone-800 text-left">
                  <span className="text-[9px] uppercase tracking-[0.15em] text-stone-400 dark:text-stone-400 font-mono font-semibold block">{t('order.orderMilestones')}</span>
                  
                  <div className="relative pl-6 space-y-6 border-l-2 border-stone-200 dark:border-stone-800">
                    {selectedOrder.timeline.map((step) => {

                      return (
                        <div key={step.title} className="relative">
                          {/* Circle indicator node */}
                          <div className={`absolute -left-[31px] top-0 w-4 h-4 rounded-full border-2 bg-white dark:bg-stone-900 flex items-center justify-center transition-all ${
                            step.done 
                              ? 'border-lux-gold text-lux-gold' 
                              : 'border-stone-300 dark:border-stone-700'
                          }`}>
                            {step.done && (
                              <div className="w-1.5 h-1.5 rounded-full bg-lux-gold" />
                            )}
                          </div>

                          <div>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 justify-between">
                              <h4 className={`text-xs font-semibold ${step.done ? 'text-stone-850 dark:text-stone-200' : 'text-stone-400 dark:text-stone-500 font-medium'}`}>
                                {step.title}
                              </h4>
                              <span className={`text-[9px] font-mono ${step.done ? 'text-lux-gold font-bold' : 'text-stone-400 dark:text-stone-500'}`}>
                                {step.date}
                              </span>
                            </div>
                            <p className={`text-[11px] leading-relaxed mt-1 font-sans font-light ${step.done ? 'text-stone-600 dark:text-stone-300' : 'text-stone-400 dark:text-stone-500'}`}>
                              {step.description}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 bg-stone-100 dark:bg-stone-900/60 border-l-2 border-lux-gold text-stone-800 dark:text-white text-[11px] rounded-xs font-sans leading-relaxed tracking-normal flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-lux-gold shrink-0 mt-0.5" />
                  <p className="font-light text-stone-600 dark:text-stone-300">
                    {t('order.reschedulePolicy')}
                  </p>
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="bg-white dark:bg-stone-950 border border-dashed border-stone-200/80 dark:border-stone-800 rounded-xs py-24 text-center font-sans">
              <ShoppingBag className="w-12 h-12 text-stone-300 dark:text-stone-700 mx-auto mb-4" />
              <h3 className="font-serif text-lg text-stone-700 dark:text-stone-300 italic">{t('common.noSelection')}</h3>
              <p className="text-xs text-stone-400 dark:text-stone-500 font-light mt-1 max-w-sm mx-auto">
                {t('order.selectOrderPrompt')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  Phone,
  MessageCircle,
  Download,
  Upload,
  CheckCircle2,
  Clock,
  Building,
  MapPin,
  Sparkles,
  ExternalLink,
  X,
  Send,
  Filter,
  Calendar,
  FileSpreadsheet,
  ArrowUpRight,
  Handshake,
  Users,
  Layers,
  Mail,
  RefreshCw,
} from 'lucide-react';
import {
  CrmInventoryItem,
  Inquiry,
  Property,
  SiteSettings,
  AreaUnit,
} from '@/lib/types';
import {
  adminSaveCrmInventoryItem,
  adminUpdateCrmInventoryStatus,
  adminDeleteCrmInventoryItem,
  adminBulkInsertCrmInventory,
  adminUpdateInquiryCrm,
  submitInquiry,
  triggerLeadEmailNotification,
} from '@/lib/db';
import { formatPKRPrice } from '@/lib/utils';
import { downloadInquiryInvoice } from '@/lib/invoice-generator';

export type CrmSubTab = 'crm-dashboard' | 'crm-inventory' | 'crm-leads' | 'crm-deals';

interface AdminCrmSuiteProps {
  activeSubTab: CrmSubTab;
  onSelectSubTab: (tab: CrmSubTab) => void;
  properties: Property[];
  inquiries: Inquiry[];
  inventory: CrmInventoryItem[];
  settings: SiteSettings | null;
  onRefreshData: () => Promise<void>;
  onShowToast: (message: string, type?: 'success' | 'error') => void;
  onPublishPlotToWebsite: (plot: CrmInventoryItem) => void;
  onEditWebsiteProperty: (prop: Property) => void;
  onDeleteConfirm: (opts: { title: string; description: string; onConfirm: () => void }) => void;
}

const CITI_PHASES = [
  'Citi Housing Samundri Road',
  'Phase 1 (Sargodha Road)',
  'Phase 2 (Sargodha Road)',
  'B Block Extension (Samundri Rd)',
  'Sports Arena',
  'Other Society',
];

const CITI_BLOCKS = [
  'A Block',
  'B Block',
  'B Block Extension',
  'C Block',
  'D Block',
  'E Block',
  'E Extension',
  'F Block',
  'G Block',
  'H Block',
  'Gold Mark Commercial',
  'Main Boulevard',
];

const PLOT_CATEGORIES = [
  'Residential Plot',
  'House / Villa',
  'Commercial Plot / Shop',
  'File / Affidavit',
  'Rental',
] as const;

const INVENTORY_STATUSES = ['Available', 'Token / Hold', 'Sold', 'Rented'] as const;
const CRM_STAGES = ['New', 'Contacted', 'Site Visit', 'Negotiation', 'Closed Won', 'Lost'] as const;

function normalizeWa(phone?: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('03') && digits.length >= 10) return `92${digits.slice(1)}`;
  return digits;
}

function getLocalToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function AdminCrmSuite({
  activeSubTab,
  onSelectSubTab,
  properties,
  inquiries,
  inventory,
  settings,
  onRefreshData,
  onShowToast,
  onPublishPlotToWebsite,
  onEditWebsiteProperty,
  onDeleteConfirm,
}: AdminCrmSuiteProps) {
  // Inventory Search & Filters
  const [inventoryViewMode, setInventoryViewMode] = useState<'sheet' | 'website'>('sheet');
  const [invSearch, setInvSearch] = useState('');
  const [invBlockFilter, setInvBlockFilter] = useState('All');
  const [invPhaseFilter, setInvPhaseFilter] = useState('All');
  const [invStatusFilter, setInvStatusFilter] = useState('All');
  const [invSizeFilter, setInvSizeFilter] = useState('All');

  // Quick Inline Add Row State
  const [quickPlotNo, setQuickPlotNo] = useState('');
  const [quickBlock, setQuickBlock] = useState('A Block');
  const [quickPhase, setQuickPhase] = useState('Citi Housing Samundri Road');
  const [quickSizeVal, setQuickSizeVal] = useState('5');
  const [quickSizeUnit, setQuickSizeUnit] = useState<AreaUnit>('Marla');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickOwnerPhone, setQuickOwnerPhone] = useState('');
  const [quickAdding, setQuickAdding] = useState(false);

  // Full Plot Modal
  const [plotModalOpen, setPlotModalOpen] = useState(false);
  const [editingPlot, setEditingPlot] = useState<Partial<CrmInventoryItem> | null>(null);
  const [savingPlot, setSavingPlot] = useState(false);

  // Bulk Import Modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);

  // Leads Pipeline State
  const [leadSearch, setLeadSearch] = useState('');
  const [leadStageFilter, setLeadStageFilter] = useState('All');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [addLeadModalOpen, setAddLeadModalOpen] = useState(false);
  const [newLead, setNewLead] = useState({
    name: '',
    phone: '',
    preferred_block: 'A Block',
    preferred_size: '5 Marla',
    budget: '',
    follow_up_date: getLocalToday(),
    crm_notes: '',
  });
  const [savingLead, setSavingLead] = useState(false);
  const [matchedLeadId, setMatchedLeadId] = useState<string | null>(null);

  // Test Email State
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const todayStr = getLocalToday();

  // Dynamic block list combining standard blocks + any custom blocks in DB
  const availableBlocks = useMemo(() => {
    const set = new Set<string>(CITI_BLOCKS);
    inventory.forEach((item) => {
      if (item.block) set.add(item.block);
    });
    return Array.from(set);
  }, [inventory]);

  // Dashboard Metrics
  const metrics = useMemo(() => {
    const availablePlots = inventory.filter((i) => i.status === 'Available').length;
    const tokenPlots = inventory.filter((i) => i.status === 'Token / Hold').length;
    const soldPlots = inventory.filter((i) => i.status === 'Sold').length;
    const newLeads = inquiries.filter((i) => (i.crm_stage || i.status) === 'New').length;
    const dueFollowUps = inquiries.filter(
      (i) => i.follow_up_date && i.follow_up_date <= todayStr && (i.crm_stage || i.status) !== 'Closed Won' && (i.crm_stage || i.status) !== 'Lost'
    ).length;
    const closedWon = inquiries.filter((i) => i.crm_stage === 'Closed Won').length;

    return {
      totalPlots: inventory.length,
      availablePlots,
      tokenPlots,
      soldPlots,
      websiteListings: properties.length,
      totalLeads: inquiries.length,
      newLeads,
      dueFollowUps,
      closedWon,
    };
  }, [inventory, properties, inquiries, todayStr]);

  // Block-wise summary for Dashboard
  const blockCounts = useMemo(() => {
    const map = new Map<string, { total: number; available: number }>();
    inventory.forEach((item) => {
      const b = item.block || 'Unassigned';
      const curr = map.get(b) || { total: 0, available: 0 };
      curr.total += 1;
      if (item.status === 'Available') curr.available += 1;
      map.set(b, curr);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].total - a[1].total);
  }, [inventory]);

  // Filtered Plot Inventory (Excel-like instant search)
  const filteredInventory = useMemo(() => {
    const q = invSearch.toLowerCase().trim();
    return inventory.filter((item) => {
      const matchesBlock = invBlockFilter === 'All' || item.block.toLowerCase() === invBlockFilter.toLowerCase();
      const matchesPhase = invPhaseFilter === 'All' || item.society_phase.toLowerCase().includes(invPhaseFilter.toLowerCase());
      const matchesStatus = invStatusFilter === 'All' || item.status === invStatusFilter;
      const sizeStr = `${item.size_value} ${item.size_unit}`;
      const matchesSize = invSizeFilter === 'All' || sizeStr.toLowerCase() === invSizeFilter.toLowerCase();

      if (!matchesBlock || !matchesPhase || !matchesStatus || !matchesSize) return false;
      if (!q) return true;

      const searchable = [
        item.plot_number,
        item.block,
        `${item.block} ${item.plot_number}`,
        `${item.plot_number} ${item.block}`,
        item.society_phase,
        item.category,
        sizeStr,
        item.road_width || '',
        item.plot_features || '',
        item.owner_name || '',
        item.owner_phone || '',
        item.notes || '',
        String(item.demand_price || ''),
      ]
        .join(' ')
        .toLowerCase();

      return q.split(/\s+/).every((token) => searchable.includes(token));
    });
  }, [inventory, invSearch, invBlockFilter, invPhaseFilter, invStatusFilter, invSizeFilter]);

  // Filtered Website Properties (Excel-like search across existing listings)
  const filteredWebsiteProperties = useMemo(() => {
    const q = invSearch.toLowerCase().trim();
    return properties.filter((p) => {
      if (invBlockFilter !== 'All') {
        const blockTerm = invBlockFilter.toLowerCase().replace(' block', '');
        const text = `${p.title} ${p.location}`.toLowerCase();
        if (!text.includes(invBlockFilter.toLowerCase()) && !text.includes(`${blockTerm} block`)) {
          return false;
        }
      }
      if (!q) return true;
      const searchable = [
        p.title,
        p.type,
        p.city,
        p.location,
        `${p.area_size} ${p.area_unit}`,
        p.description || '',
        p.agent_phone || '',
        String(p.price || ''),
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((token) => searchable.includes(token));
    });
  }, [properties, invSearch, invBlockFilter]);

  // Filtered Leads Pipeline
  const filteredLeads = useMemo(() => {
    const q = leadSearch.toLowerCase().trim();
    return inquiries.filter((inq) => {
      const stage = inq.crm_stage || inq.status || 'New';
      const matchesStage = leadStageFilter === 'All' || stage === leadStageFilter;
      if (!matchesStage) return false;
      if (!q) return true;
      const hay = [
        inq.name,
        inq.phone,
        inq.email || '',
        inq.property_title || '',
        inq.message || '',
        inq.preferred_block || '',
        inq.preferred_size || '',
        inq.budget || '',
        inq.crm_notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((token) => hay.includes(token));
    });
  }, [inquiries, leadSearch, leadStageFilter]);

  // Follow-ups & Deals Lists
  const followUpLeads = useMemo(() => {
    return inquiries
      .filter((i) => Boolean(i.follow_up_date) && i.crm_stage !== 'Closed Won' && i.crm_stage !== 'Lost')
      .sort((a, b) => (a.follow_up_date || '').localeCompare(b.follow_up_date || ''));
  }, [inquiries]);

  const tokenAndSoldPlots = useMemo(() => {
    return inventory.filter((i) => i.status === 'Token / Hold' || i.status === 'Sold');
  }, [inventory]);

  // Helper: Find matching available plots for a lead
  const getMatchingPlotsForLead = (lead: Inquiry): CrmInventoryItem[] => {
    const tokens = [lead.preferred_block || '', lead.preferred_size || '', lead.message || '']
      .join(' ')
      .toLowerCase();
    return inventory
      .filter((plot) => plot.status === 'Available')
      .filter((plot) => {
        if (!lead.preferred_block && !lead.preferred_size) return true;
        const blockMatch =
          !lead.preferred_block ||
          plot.block.toLowerCase().includes(lead.preferred_block.toLowerCase()) ||
          tokens.includes(plot.block.toLowerCase());
        const sizeStr = `${plot.size_value} ${plot.size_unit}`.toLowerCase();
        const sizeMatch =
          !lead.preferred_size ||
          sizeStr.includes(lead.preferred_size.toLowerCase()) ||
          lead.preferred_size.toLowerCase().includes(String(plot.size_value));
        return blockMatch && sizeMatch;
      })
      .slice(0, 5);
  };

  // Handlers
  const handleQuickAddPlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPlotNo.trim()) {
      onShowToast('Please enter Plot / Unit number (e.g. 59)', 'error');
      return;
    }
    setQuickAdding(true);
    try {
      await adminSaveCrmInventoryItem({
        plot_number: quickPlotNo.trim(),
        block: quickBlock,
        society_phase: quickPhase,
        category: 'Residential Plot',
        size_value: Number(quickSizeVal) || 5,
        size_unit: quickSizeUnit,
        demand_price: Number(quickPrice) || 0,
        owner_phone: quickOwnerPhone.trim(),
        status: 'Available',
      });
      setQuickPlotNo('');
      setQuickPrice('');
      setQuickOwnerPhone('');
      onShowToast(`Plot #${quickPlotNo.trim()} (${quickBlock}) added to CRM Inventory!`);
      await onRefreshData();
    } catch (err: any) {
      onShowToast(err?.message || 'Failed to add plot', 'error');
    } finally {
      setQuickAdding(false);
    }
  };

  const handleOpenNewPlotModal = () => {
    setEditingPlot({
      plot_number: '',
      block: 'A Block',
      society_phase: 'Citi Housing Samundri Road',
      category: 'Residential Plot',
      size_value: 5,
      size_unit: 'Marla',
      road_width: '40 ft',
      plot_features: '',
      demand_price: 0,
      owner_name: '',
      owner_phone: '',
      deal_type: 'Direct Owner',
      status: 'Available',
      notes: '',
    });
    setPlotModalOpen(true);
  };

  const handleSavePlotModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlot?.plot_number?.trim()) {
      onShowToast('Plot / Unit number is required', 'error');
      return;
    }
    setSavingPlot(true);
    try {
      await adminSaveCrmInventoryItem(editingPlot);
      setPlotModalOpen(false);
      setEditingPlot(null);
      onShowToast('Plot inventory record saved!');
      await onRefreshData();
    } catch (err: any) {
      onShowToast(err?.message || 'Error saving plot', 'error');
    } finally {
      setSavingPlot(false);
    }
  };

  const handleImportWebsitePropertyToCrm = async (prop: Property) => {
    try {
      const blockMatch = prop.title.match(/\b([A-H]\s*(?:Block|Ext\w*)|B\s*Block\s*Extension|Gold\s*Mark)\b/i);
      const plotMatch = prop.title.match(/(?:plot\s*(?:no|#)?\s*[:#-]?\s*)(\d+[A-Za-z]?)/i);
      await adminSaveCrmInventoryItem({
        plot_number: plotMatch?.[1] || prop.id.slice(-4),
        block: blockMatch?.[1] || 'A Block',
        society_phase: prop.location || `Citi Housing ${prop.city}`,
        category:
          prop.type.toLowerCase().includes('home')
            ? 'House / Villa'
            : prop.type.toLowerCase().includes('commercial')
            ? 'Commercial Plot / Shop'
            : 'Residential Plot',
        size_value: prop.area_size || 5,
        size_unit: prop.area_unit || 'Marla',
        demand_price: prop.price || 0,
        owner_name: prop.agent_name || 'Citi property Real Estate',
        owner_phone: prop.agent_phone || '03218653500',
        status: prop.purpose === 'rent' ? 'Rented' : 'Available',
        notes: prop.title,
        linked_property_id: prop.id,
      });
      onShowToast(`Imported "${prop.title}" into CRM Plot Inventory!`);
      await onRefreshData();
    } catch (err: any) {
      onShowToast(err?.message || 'Import failed', 'error');
    }
  };

  const handleBulkImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      onShowToast('Please paste at least one row to import', 'error');
      return;
    }

    setBulkImporting(true);
    try {
      const items: Partial<CrmInventoryItem>[] = lines.map((line) => {
        const parts = line.includes('\t') ? line.split('\t') : line.split(',');
        const clean = parts.map((p) => p.trim());
        const sizeRaw = clean[3] || '5 Marla';
        const sizeNum = parseFloat(sizeRaw) || 5;
        const sizeUnit: AreaUnit = sizeRaw.toLowerCase().includes('kanal') ? 'Kanal' : 'Marla';
        return {
          plot_number: clean[0] || 'N/A',
          block: clean[1] || 'A Block',
          society_phase: clean[2] || 'Citi Housing Samundri Road',
          size_value: sizeNum,
          size_unit: sizeUnit,
          demand_price: Number((clean[4] || '0').replace(/[^0-9]/g, '')) || 0,
          owner_name: clean[5] || '',
          owner_phone: clean[6] || '',
          notes: clean[7] || '',
          category: 'Residential Plot',
          status: 'Available',
        };
      });

      const inserted = await adminBulkInsertCrmInventory(items);
      setBulkModalOpen(false);
      setBulkText('');
      onShowToast(`Imported ${inserted} plots into CRM Inventory!`);
      await onRefreshData();
    } catch (err: any) {
      onShowToast(err?.message || 'Bulk import failed', 'error');
    } finally {
      setBulkImporting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Plot #',
      'Block',
      'Phase / Society',
      'Category',
      'Size',
      'Unit',
      'Road Width',
      'Features',
      'Demand (PKR)',
      'Rate/Marla',
      'Owner Name',
      'Owner Phone',
      'Status',
      'Notes',
    ];
    const csvRows = [
      headers.join(','),
      ...filteredInventory.map((r) =>
        [
          r.plot_number,
          r.block,
          r.society_phase,
          r.category,
          r.size_value,
          r.size_unit,
          r.road_width || '',
          r.plot_features || '',
          r.demand_price,
          r.rate_per_marla || '',
          r.owner_name || '',
          r.owner_phone || '',
          r.status,
          r.notes || '',
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `citi-property-crm-inventory-${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast(`Exported ${filteredInventory.length} inventory rows to CSV!`);
  };

  const handleCreateWalkInLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLead.name.trim() || !newLead.phone.trim()) {
      onShowToast('Client Name and Phone are required', 'error');
      return;
    }
    setSavingLead(true);
    try {
      await submitInquiry({
        name: newLead.name.trim(),
        phone: newLead.phone.trim(),
        property_title: `CRM Lead (${newLead.preferred_block} • ${newLead.preferred_size})`,
        message: [
          `Preferred: ${newLead.preferred_block}, ${newLead.preferred_size}`,
          newLead.budget ? `Budget: ${newLead.budget}` : '',
          newLead.crm_notes ? `Notes: ${newLead.crm_notes}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        type: 'Direct Inquiry',
        status: 'New',
        crm_stage: 'New',
        preferred_block: newLead.preferred_block,
        preferred_size: newLead.preferred_size,
        budget: newLead.budget,
        follow_up_date: newLead.follow_up_date,
        crm_notes: newLead.crm_notes,
      });
      setAddLeadModalOpen(false);
      setNewLead({
        name: '',
        phone: '',
        preferred_block: 'A Block',
        preferred_size: '5 Marla',
        budget: '',
        follow_up_date: todayStr,
        crm_notes: '',
      });
      onShowToast('Walk-in / Call lead added & email notification triggered!');
      await onRefreshData();
    } catch (err: any) {
      onShowToast(err?.message || 'Failed to add lead', 'error');
    } finally {
      setSavingLead(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await triggerLeadEmailNotification({
        id: `test-${Date.now()}`,
        name: 'CRM Test Alert',
        phone: '03218653500',
        email: 'info@citisproperty.com',
        property_title: 'Admin CRM Email Verification Test',
        message: 'This is a test lead alert from Citi property Real Estate Admin CRM Panel.',
        type: 'Direct Inquiry',
        created_at: new Date().toISOString(),
      });
      if (res.ok) {
        onShowToast('Test lead email sent to citiproperty90@gmail.com!');
      } else {
        onShowToast(
          `Email API note: ${res.error || 'Ensure RESEND_API_KEY is configured on Cloudflare Worker.'}`,
          'error'
        );
      }
    } finally {
      setSendingTestEmail(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top CRM Submenu Quick Switcher Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'crm-dashboard' as const, label: 'CRM Dashboard', icon: Layers },
            { id: 'crm-inventory' as const, label: `Plot Inventory (${inventory.length})`, icon: FileSpreadsheet },
            { id: 'crm-leads' as const, label: `Leads Pipeline (${inquiries.length})`, icon: Users },
            { id: 'crm-deals' as const, label: `Deals & Follow-ups (${metrics.dueFollowUps})`, icon: Handshake },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectSubTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-brand-gold-500 to-brand-gold-600 text-slate-950 font-black shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleSendTestEmail}
          disabled={sendingTestEmail}
          className="px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-brand-gold-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          title="Test Resend Email Alert to citiproperty90@gmail.com"
        >
          {sendingTestEmail ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
          <span>Test Email Alert</span>
        </button>
      </div>

      {/* ====================================================================
          SUBMENU 1: CRM DASHBOARD
         ==================================================================== */}
      {activeSubTab === 'crm-dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black text-white">Real Estate CRM Control Hub</h1>
              <p className="text-xs text-slate-400 mt-1">
                Citi Housing Faisalabad plot inventory, live website properties, client leads & follow-up pipeline
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectSubTab('crm-inventory');
                  handleOpenNewPlotModal();
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-brand-gold-500 to-brand-gold-600 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Plot to Inventory</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectSubTab('crm-leads');
                  setAddLeadModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-4 h-4 text-emerald-400" />
                <span>+ New Client Lead</span>
              </button>
            </div>
          </div>

          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Plot Inventory</span>
              <div className="text-2xl font-black text-white">{metrics.totalPlots}</div>
              <span className="text-[10px] text-emerald-400 font-bold">{metrics.availablePlots} Available</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Token / Hold</span>
              <div className="text-2xl font-black text-amber-400">{metrics.tokenPlots}</div>
              <span className="text-[10px] text-slate-400">Bayana active</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Sold / Closed</span>
              <div className="text-2xl font-black text-emerald-400">{metrics.soldPlots + metrics.closedWon}</div>
              <span className="text-[10px] text-slate-400">Completed deals</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Website Ads</span>
              <div className="text-2xl font-black text-brand-gold-400">{metrics.websiteListings}</div>
              <span className="text-[10px] text-slate-400">Live public listings</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">New Leads</span>
              <div className="text-2xl font-black text-red-400">{metrics.newLeads}</div>
              <span className="text-[10px] text-slate-400">{metrics.totalLeads} Total leads</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-400">Due Follow-ups</span>
              <div className="text-2xl font-black text-sky-400">{metrics.dueFollowUps}</div>
              <span className="text-[10px] text-slate-400">Scheduled today/overdue</span>
            </div>
          </div>

          {/* Email Notification Status Banner */}
          <div className="bg-slate-900/90 border border-brand-gold-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-brand-gold-500/15 border border-brand-gold-500/30 flex items-center justify-center text-brand-gold-400 shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-black text-white">Instant Email Lead Alerts Active (Resend)</div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  All Popup, Contact, Property Detail & Listing Submissions automatically send branded HTML alerts from{' '}
                  <span className="text-brand-gold-300 font-semibold">info@citisproperty.com</span> to{' '}
                  <span className="text-emerald-400 font-semibold">citiproperty90@gmail.com</span>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSendTestEmail}
              disabled={sendingTestEmail}
              className="px-3.5 py-2 rounded-xl bg-brand-gold-500/15 hover:bg-brand-gold-500/25 border border-brand-gold-500/40 text-brand-gold-300 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {sendingTestEmail ? 'Sending...' : 'Send Test Email'}
            </button>
          </div>

          {/* Block-Wise Inventory Quick Jump */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-white">Citi Housing Block-Wise Inventory</h2>
                <p className="text-[11px] text-slate-400">
                  Click any block to open its plots directly in Excel Inventory View
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInvBlockFilter('All');
                  setInventoryViewMode('sheet');
                  onSelectSubTab('crm-inventory');
                }}
                className="text-xs font-bold text-brand-gold-400 hover:underline cursor-pointer"
              >
                Open Full Excel Sheet →
              </button>
            </div>

            {blockCounts.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {blockCounts.map(([blockName, counts]) => (
                  <button
                    key={blockName}
                    type="button"
                    onClick={() => {
                      setInvBlockFilter(blockName);
                      setInventoryViewMode('sheet');
                      onSelectSubTab('crm-inventory');
                    }}
                    className="p-3.5 rounded-2xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-brand-gold-500/50 text-left transition-all cursor-pointer group"
                  >
                    <div className="text-xs font-black text-white group-hover:text-brand-gold-400">{blockName}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      <span className="text-emerald-400 font-bold">{counts.available}</span> / {counts.total} plots
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
                <p className="text-xs text-slate-400">
                  Your Plot Inventory Sheet is empty. Add plots directly or import your existing {properties.length} website properties in 1 click!
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSubTab('crm-inventory');
                      handleOpenNewPlotModal();
                    }}
                    className="px-4 py-2 rounded-xl bg-brand-gold-500 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    + Add First Plot
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInventoryViewMode('website');
                      onSelectSubTab('crm-inventory');
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-white font-bold text-xs cursor-pointer"
                  >
                    Browse {properties.length} Website Properties
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUBMENU 2: PLOT INVENTORY (EXCEL-STYLE INSTANT SEARCH & GRID)
         ==================================================================== */}
      {activeSubTab === 'crm-inventory' && (
        <div className="space-y-5">
          {/* Header + Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black text-white">Plot & Property Inventory (Excel View)</h1>
              <p className="text-xs text-slate-400 mt-1">
                Type Plot # (e.g. <strong className="text-brand-gold-400">59</strong>, <strong className="text-brand-gold-400">60</strong>) or Block (e.g. <strong className="text-brand-gold-400">A Block</strong>) for instant filtering
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setBulkModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>Bulk Paste Excel</span>
              </button>
              <button
                type="button"
                onClick={handleOpenNewPlotModal}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-brand-gold-500 to-brand-gold-600 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Add Plot</span>
              </button>
            </div>
          </div>

          {/* Dataset Switcher: Plot Sheet vs All Website Listings */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setInventoryViewMode('sheet')}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                inventoryViewMode === 'sheet'
                  ? 'bg-brand-gold-500/15 border-brand-gold-500 text-brand-gold-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              Dealer Plot Inventory ({inventory.length})
            </button>
            <button
              type="button"
              onClick={() => setInventoryViewMode('website')}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                inventoryViewMode === 'website'
                  ? 'bg-brand-gold-500/15 border-brand-gold-500 text-brand-gold-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              All Website Properties / Ads ({properties.length})
            </button>
          </div>

          {/* Instant Excel Search & Multi-Filters */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-brand-gold-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="Instant search: 59, 60, A Block, 5 Marla, Corner, Owner phone..."
                  className="w-full bg-slate-950 border border-slate-700 focus:border-brand-gold-500 rounded-xl pl-10 pr-9 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                {invSearch && (
                  <button
                    type="button"
                    onClick={() => setInvSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="md:col-span-2">
                <select
                  value={invBlockFilter}
                  onChange={(e) => setInvBlockFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                >
                  <option value="All">All Blocks</option>
                  {availableBlocks.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={invPhaseFilter}
                  onChange={(e) => setInvPhaseFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                >
                  <option value="All">All Phases</option>
                  {CITI_PHASES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 flex gap-2">
                <select
                  value={invSizeFilter}
                  onChange={(e) => setInvSizeFilter(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2.5 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                >
                  <option value="All">All Sizes</option>
                  <option value="5 Marla">5 Marla</option>
                  <option value="7 Marla">7 Marla</option>
                  <option value="10 Marla">10 Marla</option>
                  <option value="1 Kanal">1 Kanal</option>
                  <option value="2 Kanal">2 Kanal</option>
                </select>
                <select
                  value={invStatusFilter}
                  onChange={(e) => setInvStatusFilter(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2.5 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                >
                  <option value="All">All Status</option>
                  {INVENTORY_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Block Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 mr-1 inline-flex items-center gap-1">
                <Filter className="w-3 h-3" /> Quick Block:
              </span>
              {['All', 'A Block', 'B Block', 'B Block Extension', 'D Block', 'E Block', 'E Extension', 'F Block', 'G Block', 'Gold Mark Commercial'].map((blk) => (
                <button
                  key={blk}
                  type="button"
                  onClick={() => setInvBlockFilter(blk)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    invBlockFilter === blk
                      ? 'bg-brand-gold-500 text-slate-950'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {blk}
                </button>
              ))}
            </div>
          </div>

          {inventoryViewMode === 'sheet' ? (
            <>
              {/* Quick 5-Second Inline Plot Entry Bar */}
              <form
                onSubmit={handleQuickAddPlot}
                className="bg-slate-900/70 border border-dashed border-brand-gold-500/40 rounded-2xl p-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 items-center"
              >
                <input
                  type="text"
                  value={quickPlotNo}
                  onChange={(e) => setQuickPlotNo(e.target.value)}
                  placeholder="Plot # (e.g. 59) *"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                />
                <select
                  value={quickBlock}
                  onChange={(e) => setQuickBlock(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white"
                >
                  {availableBlocks.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
                <select
                  value={quickPhase}
                  onChange={(e) => setQuickPhase(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white lg:col-span-2"
                >
                  {CITI_PHASES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <div className="flex gap-1">
                  <input
                    type="number"
                    step="0.5"
                    value={quickSizeVal}
                    onChange={(e) => setQuickSizeVal(e.target.value)}
                    className="w-16 bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-xs text-white"
                  />
                  <select
                    value={quickSizeUnit}
                    onChange={(e) => setQuickSizeUnit(e.target.value as AreaUnit)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-1.5 py-2 text-xs text-white"
                  >
                    <option value="Marla">Marla</option>
                    <option value="Kanal">Kanal</option>
                  </select>
                </div>
                <input
                  type="number"
                  value={quickPrice}
                  onChange={(e) => setQuickPrice(e.target.value)}
                  placeholder="Demand PKR"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                />
                <input
                  type="tel"
                  value={quickOwnerPhone}
                  onChange={(e) => setQuickOwnerPhone(e.target.value)}
                  placeholder="Owner Phone"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={quickAdding}
                  className="py-2 px-3 rounded-xl bg-brand-gold-500 hover:bg-brand-gold-600 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  {quickAdding ? 'Saving...' : '+ Quick Add'}
                </button>
              </form>

              {/* Excel-Style Plot Inventory Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 font-bold uppercase tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="p-3.5">Plot #</th>
                        <th className="p-3.5">Block & Phase</th>
                        <th className="p-3.5">Size & Features</th>
                        <th className="p-3.5">Demand (PKR)</th>
                        <th className="p-3.5">Owner / Dealer</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">CRM Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredInventory.length > 0 ? (
                        filteredInventory.map((item) => {
                          const wa = normalizeWa(item.owner_phone);
                          return (
                            <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                              <td className="p-3.5">
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand-gold-500/15 border border-brand-gold-500/40 text-brand-gold-300 font-black text-xs">
                                  #{item.plot_number}
                                </span>
                                <div className="text-[10px] text-slate-500 mt-1">{item.category}</div>
                              </td>
                              <td className="p-3.5">
                                <div className="font-extrabold text-white">{item.block}</div>
                                <div className="text-[11px] text-slate-400">{item.society_phase}</div>
                              </td>
                              <td className="p-3.5">
                                <div className="font-bold text-slate-200">
                                  {item.size_value} {item.size_unit}
                                  {item.road_width ? ` • ${item.road_width}` : ''}
                                </div>
                                {item.plot_features && (
                                  <div className="text-[10px] text-amber-300 mt-0.5">{item.plot_features}</div>
                                )}
                                {item.notes && (
                                  <div className="text-[10px] text-slate-400 line-clamp-1 max-w-xs mt-0.5">{item.notes}</div>
                                )}
                              </td>
                              <td className="p-3.5">
                                <div className="font-black text-brand-gold-400">
                                  {item.demand_price > 0 ? formatPKRPrice(item.demand_price) : 'Call / Net'}
                                </div>
                                {item.rate_per_marla && item.rate_per_marla > 0 ? (
                                  <div className="text-[10px] text-slate-400">
                                    {formatPKRPrice(item.rate_per_marla)} / Marla
                                  </div>
                                ) : null}
                              </td>
                              <td className="p-3.5">
                                <div className="font-semibold text-white text-xs">
                                  {item.owner_name || item.deal_type || 'Direct'}
                                </div>
                                {item.owner_phone ? (
                                  <a
                                    href={`https://wa.me/${wa}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] text-emerald-400 hover:underline font-bold inline-flex items-center gap-1"
                                  >
                                    <Phone className="w-3 h-3" />
                                    {item.owner_phone}
                                  </a>
                                ) : (
                                  <span className="text-[10px] text-slate-500">No phone</span>
                                )}
                              </td>
                              <td className="p-3.5">
                                <select
                                  value={item.status}
                                  onChange={async (e) => {
                                    await adminUpdateCrmInventoryStatus(item.id, e.target.value);
                                    onShowToast(`Plot #${item.plot_number} marked ${e.target.value}`);
                                    await onRefreshData();
                                  }}
                                  className={`rounded-lg px-2 py-1 text-[11px] font-bold border cursor-pointer ${
                                    item.status === 'Available'
                                      ? 'bg-emerald-950/50 border-emerald-600/40 text-emerald-300'
                                      : item.status === 'Token / Hold'
                                      ? 'bg-amber-950/50 border-amber-600/40 text-amber-300'
                                      : item.status === 'Sold'
                                      ? 'bg-red-950/50 border-red-600/40 text-red-300'
                                      : 'bg-slate-950 border-slate-700 text-slate-300'
                                  }`}
                                >
                                  {INVENTORY_STATUSES.map((s) => (
                                    <option key={s} value={s}>{s}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-3.5 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onPublishPlotToWebsite(item)}
                                    className="px-2.5 py-1.5 rounded-lg bg-brand-gold-500/15 hover:bg-brand-gold-500/30 border border-brand-gold-500/40 text-brand-gold-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                    title="Publish this plot as a live Website Ad / Listing"
                                  >
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                    <span>Post Ad</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPlot(item);
                                      setPlotModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                                    title="Edit Plot"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onDeleteConfirm({
                                        title: `Delete Plot #${item.plot_number}?`,
                                        description: `Remove Plot #${item.plot_number} (${item.block}) from CRM Inventory.`,
                                        onConfirm: async () => {
                                          await adminDeleteCrmInventoryItem(item.id);
                                          onShowToast(`Plot #${item.plot_number} removed`);
                                          await onRefreshData();
                                        },
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 text-red-400 cursor-pointer"
                                    title="Delete Plot"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-slate-500">
                            No plots found matching &ldquo;{invSearch || invBlockFilter}&rdquo;. Use the Quick Add bar above or switch to &ldquo;All Website Properties&rdquo;.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            /* ALL WEBSITE PROPERTIES / ADS VIEW */
            <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 font-bold uppercase tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3.5">Listing Title</th>
                      <th className="p-3.5">Type / Purpose</th>
                      <th className="p-3.5">Size</th>
                      <th className="p-3.5">Demand</th>
                      <th className="p-3.5">Location</th>
                      <th className="p-3.5 text-right">CRM Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredWebsiteProperties.length > 0 ? (
                      filteredWebsiteProperties.map((prop) => (
                        <tr key={prop.id} className="hover:bg-slate-800/40">
                          <td className="p-3.5">
                            <div className="font-bold text-white line-clamp-1">{prop.title}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{prop.id}</div>
                          </td>
                          <td className="p-3.5">
                            <span className="text-slate-200 font-semibold">{prop.type}</span>
                            <div className="text-[10px] text-emerald-400 font-bold uppercase">
                              {prop.purpose === 'buy' ? 'For Sale' : 'For Rent'}
                            </div>
                          </td>
                          <td className="p-3.5 text-slate-300 font-bold">
                            {prop.area_size} {prop.area_unit}
                          </td>
                          <td className="p-3.5 font-black text-brand-gold-400">{formatPKRPrice(prop.price)}</td>
                          <td className="p-3.5 text-slate-300">{prop.location}</td>
                          <td className="p-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleImportWebsitePropertyToCrm(prop)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] cursor-pointer"
                              >
                                + Save to Plot Sheet
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditWebsiteProperty(prop)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                                title="Edit Website Listing"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={`/property/${prop.slug || prop.id}/`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-brand-gold-400"
                                title="View Live"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-500">
                          No website properties matched your filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          SUBMENU 3: LEADS PIPELINE & SMART PLOT MATCHER
         ==================================================================== */}
      {activeSubTab === 'crm-leads' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black text-white">Client Leads Pipeline</h1>
              <p className="text-xs text-slate-400 mt-1">
                Manage website popup leads, inquiries, walk-in clients, follow-ups & matching plots
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddLeadModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-brand-gold-500 to-brand-gold-600 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add Walk-in / Call Lead</span>
            </button>
          </div>

          {/* Search & Stage Filter Pills */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={leadSearch}
                onChange={(e) => setLeadSearch(e.target.value)}
                placeholder="Search leads by client name, phone, preferred block, budget or notes..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:border-brand-gold-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['All', ...CRM_STAGES].map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setLeadStageFilter(stage)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    leadStageFilter === stage
                      ? 'bg-brand-gold-500 text-slate-950 font-black'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {stage}
                </button>
              ))}
            </div>
          </div>

          {/* Lead Cards */}
          <div className="space-y-3.5">
            {filteredLeads.length > 0 ? (
              filteredLeads.map((lead) => {
                const currentStage = lead.crm_stage || lead.status || 'New';
                const wa = normalizeWa(lead.phone);
                const matches = getMatchingPlotsForLead(lead);
                const isShowingMatches = matchedLeadId === lead.id;

                return (
                  <div
                    key={lead.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-white">{lead.name}</span>
                          <a
                            href={`https://wa.me/${wa}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-emerald-400 hover:underline inline-flex items-center gap-1"
                          >
                            <Phone className="w-3 h-3" />
                            {lead.phone}
                          </a>
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-brand-gold-300 text-[10px] font-bold">
                            {lead.property_title || 'General Lead'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 whitespace-pre-line">{lead.message}</p>
                        {(lead.preferred_block || lead.preferred_size || lead.budget) && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {lead.preferred_block && (
                              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300">
                                Block: {lead.preferred_block}
                              </span>
                            )}
                            {lead.preferred_size && (
                              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300">
                                Size: {lead.preferred_size}
                              </span>
                            )}
                            {lead.budget && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-[10px] font-bold text-amber-300">
                                Budget: {lead.budget}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Pipeline Controls */}
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={currentStage}
                          onChange={async (e) => {
                            const val = e.target.value;
                            const mappedStatus =
                              val === 'New' ? 'New' : val === 'Closed Won' || val === 'Lost' ? 'Closed' : 'Contacted';
                            await adminUpdateInquiryCrm(lead.id, { crm_stage: val, status: mappedStatus });
                            onShowToast(`Lead stage updated to ${val}`);
                            await onRefreshData();
                          }}
                          className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                        >
                          {CRM_STAGES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>

                        <input
                          type="date"
                          value={lead.follow_up_date || ''}
                          onChange={async (e) => {
                            await adminUpdateInquiryCrm(lead.id, { follow_up_date: e.target.value });
                            onShowToast(`Follow-up set for ${e.target.value || 'cleared'}`);
                            await onRefreshData();
                          }}
                          className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200"
                          title="Next Follow-up Date"
                        />

                        <button
                          type="button"
                          onClick={() => setMatchedLeadId(isShowingMatches ? null : lead.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-brand-gold-500/15 border border-brand-gold-500/40 text-brand-gold-300 text-[11px] font-bold cursor-pointer"
                        >
                          Matching Plots ({matches.length})
                        </button>

                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => downloadInquiryInvoice(lead, settings)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                        >
                          Slip
                        </button>
                      </div>
                    </div>

                    {/* CRM Notes Inline */}
                    <div className="pt-2 border-t border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      {editingNoteId === lead.id ? (
                        <div className="flex-1 flex gap-2">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Write call note or client requirement..."
                            className="flex-1 bg-slate-950 border border-brand-gold-500 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpdateInquiryCrm(lead.id, { crm_notes: noteDraft });
                              setEditingNoteId(null);
                              onShowToast('CRM note saved!');
                              await onRefreshData();
                            }}
                            className="px-3 py-1.5 rounded-xl bg-brand-gold-500 text-slate-950 font-black text-xs cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex-1 flex items-center justify-between gap-2 text-xs text-slate-400">
                          <span>
                            <strong className="text-slate-300">Dealer Note:</strong>{' '}
                            {lead.crm_notes || 'No follow-up notes yet.'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(lead.id);
                              setNoteDraft(lead.crm_notes || '');
                            }}
                            className="text-brand-gold-400 hover:underline font-bold text-[11px] cursor-pointer"
                          >
                            Edit Note
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Smart Matching Plots Drawer */}
                    {isShowingMatches && (
                      <div className="bg-slate-950 border border-brand-gold-500/30 rounded-xl p-3 space-y-2">
                        <div className="text-[11px] font-black text-brand-gold-300 uppercase">
                          Available Plots Matching Lead
                        </div>
                        {matches.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {matches.map((m) => (
                              <div key={m.id} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs">
                                <div className="font-black text-white">
                                  Plot #{m.plot_number} • {m.block}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {m.size_value} {m.size_unit} • {m.society_phase}
                                </div>
                                <div className="text-brand-gold-400 font-black mt-0.5">
                                  {m.demand_price > 0 ? formatPKRPrice(m.demand_price) : 'Call for Rate'}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500">No available plots matched yet in CRM Inventory.</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
                No leads found in this stage.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUBMENU 4: DEALS & FOLLOW-UPS TRACKER
         ==================================================================== */}
      {activeSubTab === 'crm-deals' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Follow-ups Queue */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-sky-400" />
                  <span>Scheduled Follow-ups ({followUpLeads.length})</span>
                </h2>
                <p className="text-[11px] text-slate-400">Clients with active callback / visit dates</p>
              </div>
            </div>

            <div className="space-y-2.5">
              {followUpLeads.length > 0 ? (
                followUpLeads.map((lead) => {
                  const isDue = (lead.follow_up_date || '') <= todayStr;
                  const wa = normalizeWa(lead.phone);
                  return (
                    <div
                      key={lead.id}
                      className={`p-3.5 rounded-2xl border space-y-2 ${
                        isDue ? 'bg-amber-950/20 border-amber-500/40' : 'bg-slate-950 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-xs text-white">{lead.name}</div>
                          <div className="text-[11px] text-emerald-400 font-bold">{lead.phone}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            isDue ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {lead.follow_up_date === todayStr ? 'DUE TODAY' : lead.follow_up_date}
                        </span>
                      </div>
                      {lead.crm_notes && <p className="text-[11px] text-slate-300">{lead.crm_notes}</p>}
                      <div className="flex items-center gap-2">
                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                        >
                          WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpdateInquiryCrm(lead.id, { crm_stage: 'Closed Won', status: 'Closed' });
                            onShowToast(`${lead.name} marked Closed Won!`);
                            await onRefreshData();
                          }}
                          className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[11px] font-bold cursor-pointer"
                        >
                          Mark Won
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-center text-xs text-slate-500">
                  No scheduled follow-ups yet. Set a Follow-up Date on any lead in the Pipeline tab.
                </div>
              )}
            </div>
          </div>

          {/* Token / Bayana & Sold Plots */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Handshake className="w-4 h-4 text-brand-gold-400" />
                <span>Token / Bayana &amp; Sold Plots ({tokenAndSoldPlots.length})</span>
              </h2>
              <p className="text-[11px] text-slate-400">Active bayana holds and completed plot deals</p>
            </div>

            <div className="space-y-2.5">
              {tokenAndSoldPlots.length > 0 ? (
                tokenAndSoldPlots.map((plot) => (
                  <div
                    key={plot.id}
                    className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-black text-xs text-white">
                        Plot #{plot.plot_number} • {plot.block}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {plot.size_value} {plot.size_unit} • {plot.society_phase}
                      </div>
                      <div className="text-xs font-black text-brand-gold-400 mt-0.5">
                        {plot.demand_price > 0 ? formatPKRPrice(plot.demand_price) : 'Negotiated'}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black ${
                        plot.status === 'Sold'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {plot.status}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-500">
                  No plots currently marked Token / Hold or Sold.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL: ADD / EDIT PLOT INVENTORY
         ==================================================================== */}
      {plotModalOpen && editingPlot && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-lg font-black text-white">
                {editingPlot.id ? `Edit Plot #${editingPlot.plot_number}` : 'Add Plot to CRM Inventory'}
              </h2>
              <button
                type="button"
                onClick={() => setPlotModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlotModal} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Plot / Unit # *</label>
                  <input
                    type="text"
                    required
                    value={editingPlot.plot_number || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, plot_number: e.target.value })}
                    placeholder="e.g. 59"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Block *</label>
                  <input
                    list="crm-blocks-list"
                    value={editingPlot.block || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, block: e.target.value })}
                    placeholder="e.g. A Block"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                  <datalist id="crm-blocks-list">
                    {availableBlocks.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Status</label>
                  <select
                    value={editingPlot.status || 'Available'}
                    onChange={(e) => setEditingPlot({ ...editingPlot, status: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    {INVENTORY_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Society / Phase</label>
                  <input
                    list="crm-phases-list"
                    value={editingPlot.society_phase || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, society_phase: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                  <datalist id="crm-phases-list">
                    {CITI_PHASES.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Category</label>
                  <select
                    value={editingPlot.category || 'Residential Plot'}
                    onChange={(e) => setEditingPlot({ ...editingPlot, category: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    {PLOT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Area Size</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editingPlot.size_value ?? 5}
                    onChange={(e) => setEditingPlot({ ...editingPlot, size_value: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Unit</label>
                  <select
                    value={editingPlot.size_unit || 'Marla'}
                    onChange={(e) => setEditingPlot({ ...editingPlot, size_unit: e.target.value as AreaUnit })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    <option value="Marla">Marla</option>
                    <option value="Kanal">Kanal</option>
                    <option value="Sq. Ft">Sq. Ft</option>
                    <option value="Sq. Yds">Sq. Yds</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Road Width</label>
                  <input
                    type="text"
                    value={editingPlot.road_width || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, road_width: e.target.value })}
                    placeholder="40 ft / 60 ft"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Demand (PKR)</label>
                  <input
                    type="number"
                    value={editingPlot.demand_price ?? 0}
                    onChange={(e) => setEditingPlot({ ...editingPlot, demand_price: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Features (Corner / Park)</label>
                  <input
                    type="text"
                    value={editingPlot.plot_features || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, plot_features: e.target.value })}
                    placeholder="Corner, Park Facing, Possession"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Owner / Dealer Name</label>
                  <input
                    type="text"
                    value={editingPlot.owner_name || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, owner_name: e.target.value })}
                    placeholder="Owner Name"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Owner / Dealer Phone</label>
                  <input
                    type="tel"
                    value={editingPlot.owner_phone || ''}
                    onChange={(e) => setEditingPlot({ ...editingPlot, owner_phone: e.target.value })}
                    placeholder="03001234567"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-400 uppercase mb-1">Private Dealer Notes</label>
                <textarea
                  rows={2}
                  value={editingPlot.notes || ''}
                  onChange={(e) => setEditingPlot({ ...editingPlot, notes: e.target.value })}
                  placeholder="Net final rate, file/allotment status, keys location..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlotModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlot}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-brand-gold-500 to-brand-gold-600 text-slate-950 font-black cursor-pointer disabled:opacity-50"
                >
                  {savingPlot ? 'Saving...' : 'Save Plot Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL: BULK EXCEL / CSV PASTE IMPORT
         ==================================================================== */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-lg font-black text-white">Bulk Import Plots (Excel / CSV Paste)</h2>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Paste one plot per line (comma or tab separated from Excel):<br />
              <code className="text-brand-gold-300">Plot #, Block, Phase, Size, Demand PKR, Owner Name, Owner Phone, Notes</code>
            </p>
            <form onSubmit={handleBulkImportSubmit} className="space-y-4">
              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'59, A Block, Citi Housing Samundri Road, 5 Marla, 11500000, Haji Akram, 03001234567, Corner Plot\n60, A Block, Citi Housing Samundri Road, 5 Marla, 10800000, Tariq Sb, 03217654321, Possession Ready'}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white font-mono"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkImporting}
                  className="px-5 py-2 rounded-xl bg-brand-gold-500 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {bulkImporting ? 'Importing...' : 'Import Plots Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL: ADD WALK-IN / CALL LEAD
         ==================================================================== */}
      {addLeadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-lg font-black text-white">Add Walk-in / Phone Lead</h2>
              <button
                type="button"
                onClick={() => setAddLeadModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateWalkInLead} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Client Name *</label>
                  <input
                    type="text"
                    required
                    value={newLead.name}
                    onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Phone / WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    value={newLead.phone}
                    onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Preferred Block</label>
                  <select
                    value={newLead.preferred_block}
                    onChange={(e) => setNewLead({ ...newLead, preferred_block: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    {availableBlocks.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Size</label>
                  <input
                    type="text"
                    value={newLead.preferred_size}
                    onChange={(e) => setNewLead({ ...newLead, preferred_size: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-400 uppercase mb-1">Follow-up Date</label>
                  <input
                    type="date"
                    value={newLead.follow_up_date}
                    onChange={(e) => setNewLead({ ...newLead, follow_up_date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-400 uppercase mb-1">Budget Range</label>
                <input
                  type="text"
                  value={newLead.budget}
                  onChange={(e) => setNewLead({ ...newLead, budget: e.target.value })}
                  placeholder="e.g. 1.2 Crore - 1.5 Crore"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-400 uppercase mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={newLead.crm_notes}
                  onChange={(e) => setNewLead({ ...newLead, crm_notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddLeadModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLead}
                  className="px-5 py-2 rounded-xl bg-brand-gold-500 text-slate-950 font-black cursor-pointer disabled:opacity-50"
                >
                  {savingLead ? 'Saving...' : 'Add Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

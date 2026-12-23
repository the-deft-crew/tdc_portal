// AdminUserList.js: all students / brands / employers / travelers (design/portal/AdStudents, AdBrands, AdEmployers, AdTravelers),
// quick view, brand offer QR codes and redemptions.
// feat/admin-paging: the list is paged on the server (GET /api/admin/users/:role?page=…, 50 per page): search,
// filters, sort, the stat cards and the filter dropdowns come from the server; "select all filtered" asks for the ids;
// Export downloads the server's CSV (every matching row). Same Pager, loading / empty / error states as Universities.
import React, { useState, useEffect, useMemo, useRef } from "react";
import { downloadBrandLogoReport } from "../services/brandLogoReport";
import { useNavigate } from "react-router-dom";
import QRCode from "qrcode";
import Ico from "../portal/Ico";
import { TOKEN } from "../portal/tokens";
import { PageLoading, PageHeader, Button, IconButton, Spinner, StatCard, SearchInput, Segmented, Modal, EmptyState, Pill, Card, Facts, Select, Input, toast, confirmDialog } from "../portal/kit";
import DeleteAccountDialog from "../portal/DeleteAccountDialog";
import FeatureBulkDialog from "../portal/FeatureBulkDialog";
import "./styles/AdminUserList.css";
import { redemptionPlace } from "../portal/storeBadge";
import { API_ORIGIN } from "../config/api";
import trialApi from "../services/trialApi";
import { formatIds, copyText } from "../portal/idSelection";
import { ErrorNote, Pager, PER_PAGE, plainError as loadErrorText } from "./universitiesUi";
import PartnerPortalAccess from "../portal/PartnerPortalAccess";
import { useAdminCan } from "../portal/adminAccess";

// Header copy from the design boards; the number is the count of loaded accounts.
const fmtCount = (n) => (n == null ? "" : Number(n).toLocaleString("en-US"));
const BOARD = {
  student: { title: "all students", sub: (n) => (n == null ? "registered tdc users." : `${fmtCount(n)} registered tdc users.`) },
  brand: { title: "all brands", sub: (n) => (n == null ? "partner brands across Karachi, Lahore and Islamabad." : `${fmtCount(n)} partner brands across Karachi, Lahore and Islamabad.`) },
  employee: { title: "all employers", sub: (n) => (n == null ? "companies hiring through the career hub." : `${fmtCount(n)} companies hiring through the career hub.`) },
  traveler: { title: "all travelers", sub: (n) => (n == null ? "users with a traveler account." : `users with a traveler account. ${fmtCount(n)} so far.`) },
};
const ROLE_ICON = { student: "grad", brand: "store", employee: "briefcase", traveler: "plane", admin: "shield" };
const ROLE_TONE = { student: "blue", brand: "purple", employee: "green", traveler: "ink", admin: "red" };
const APP_TONE = { pending: "orange", reviewed: "blue", shortlisted: "green", interview: "purple", rejected: "red", hired: "green" };

// heading: the page title (default "all students" etc.); initialStatus: "pending" opens on the accounts waiting for approval
export default function AdminUserList({ role, title, heading = "", initialStatus = "all" }) {
  // one page from the server: { items, total, page, pageSize, pages, stats, facets }
  const [pageData, setPageData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const users = useMemo(() => pageData?.items || [], [pageData]);
  // every row seen (pages, "select all filtered"): selections on other pages keep their name / status
  const knownRows = useRef(new Map());
  const reqSeq = useRef(0);
  // employers: is their company verified for First Hire Free? (null when that pilot isn't set up)
  const [companyStatus, setCompanyStatus] = useState(null);
  useEffect(() => { if (role === "employee") trialApi.companyStatus().then(setCompanyStatus); }, [role]);
  const [exportingLogos, setExportingLogos] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300); return () => clearTimeout(t); }, [searchTerm]);
  // the filter set whose every row was selected with "select all filtered" (its query string)
  const [allSelectedFor, setAllSelectedFor] = useState(null);
  const [filterStatus, setFilterStatus] = useState(initialStatus);
  const [filterReferral, setFilterReferral] = useState("all");
  const [filterUniversity, setFilterUniversity] = useState("all");
  const [filterCity, setFilterCity] = useState("all");
  // rows picked for "copy ids" (kept across pages and filters until cleared)
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [copyFallback, setCopyFallback] = useState("");
  // "Features…": turn a feature on / off for the selected rows (brands, employers, students)
  const [bulkOpen, setBulkOpen] = useState(false);
  // P5a: buttons follow the permission of the route they call (same as the server)
  const can = useAdminCan();
  const canFeatures = (role === "student" || role === "brand" || role === "employee") && can("features.manage");
  const [togglingId, setTogglingId] = useState(null);
  const [bulkVerifying, setBulkVerifying] = useState(false);
  // permanent delete (students only here; brands are deleted from Brand Approvals)
  const [deleteId, setDeleteId] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [sortField, setSortField] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [refreshing, setRefreshing] = useState(false);
  const [userDetails, setUserDetails] = useState({
    offers: [],
    jobs: [],
    applications: [],
    claimedOffers: [],
    savings: [],
    resume: null,
    stats: {}
  });
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [activeStatFilter, setActiveStatFilter] = useState(initialStatus === "pending" ? "pending" : null);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [isTablet, setIsTablet] = useState(window.innerWidth <= 1024);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);

  // QR Code states
  const [showQRModal, setShowQRModal] = useState(false);
  const [qrImage, setQrImage] = useState(null);
  const [selectedOfferForQR, setSelectedOfferForQR] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [generatingQR, setGeneratingQR] = useState(false);
  const [copied, setCopied] = useState(false);

  // Brand Redemptions Drill-Down states
  const [showRedemptionsModal, setShowRedemptionsModal] = useState(false);
  const [brandRedemptions, setBrandRedemptions] = useState([]);
  const [brandRedemptionStats, setBrandRedemptionStats] = useState({
    totalRedemptions: 0,
    totalRevenue: 0,
    totalBill: 0,
    totalSaved: 0,
    uniqueStudents: 0,
    onlineCount: 0,
    inStoreCount: 0,
    onlineSaved: 0,
    inStoreSaved: 0
  });
  const [loadingRedemptions, setLoadingRedemptions] = useState(false);
  const [redemptionSearchTerm, setRedemptionSearchTerm] = useState("");
  const [redemptionFilter, setRedemptionFilter] = useState("all");

  // Refs for scroll management
  const modalRef = useRef(null);
  const modalBodyRef = useRef(null);
  const pageWrapperRef = useRef(null);
  const tableContainerRef = useRef(null);

  const navigate = useNavigate();

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
      setIsTablet(window.innerWidth <= 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const getAuthHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`,
    "Content-Type": "application/json",
  });

  useEffect(() => {
    setSelectedIds(new Set());
    setAllSelectedFor(null);
    knownRows.current = new Map();
    setPageData(null);
    setFilterUniversity("all");
    setCopyFallback("");
  }, [role]);

  // the server's query for the current filters (no page): also the key of "select all filtered"
  const filterQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (debouncedSearch) p.set("q", debouncedSearch);
    if (filterStatus !== "all") p.set("status", filterStatus);
    if (filterReferral !== "all") p.set("referral", filterReferral);
    if (role === "student" && filterUniversity !== "all") p.set("university", filterUniversity);
    if (role === "student" && filterCity !== "all") p.set("city", filterCity);
    p.set("sort", sortField);
    p.set("dir", sortDirection);
    return p.toString();
  }, [role, debouncedSearch, filterStatus, filterReferral, filterUniversity, filterCity, sortField, sortDirection]);

  useEffect(() => {
    fetchUsers(currentPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchUsers reads these
  }, [role, filterQuery, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterStatus, filterReferral, filterUniversity, filterCity, sortField, sortDirection]);

  useEffect(() => {
    if (showModal && modalBodyRef.current) {
      setTimeout(() => {
        if (modalBodyRef.current) {
          modalBodyRef.current.scrollTop = 0;
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }, 50);
    }
  }, [showModal]);

  const noun = role === "employee" ? "employer" : role;
  // one page; a newer request wins (fast typing, quick page clicks)
  const fetchUsers = async (pageNo = currentPage) => {
    const seq = ++reqSeq.current;
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${API_ORIGIN}/api/admin/users/${role}?${filterQuery}&page=${pageNo}&pageSize=${PER_PAGE}`, { headers: getAuthHeaders() });
      const data = await res.json().catch(() => null);
      if (seq !== reqSeq.current) return;
      if (!res.ok || !data || !Array.isArray(data.items)) throw Object.assign(new Error((data && (data.message || data.error)) || ""), { status: res.status });
      data.items.forEach((u) => knownRows.current.set(u._id, u));
      setPageData(data);
      if (data.page !== pageNo) setCurrentPage(data.page);
    } catch (err) {
      if (seq === reqSeq.current) setLoadError(loadErrorText(err, `the ${noun} list`));
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  };

  // every row of the current filters, 100 at a time (the brands' logo report)
  const fetchAllFiltered = async () => {
    const all = [];
    for (let p = 1; ; p++) {
      const res = await fetch(`${API_ORIGIN}/api/admin/users/${role}?${filterQuery}&page=${p}&pageSize=100`, { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.items)) throw new Error("could not load the list");
      all.push(...data.items);
      if (p >= data.pages) return all;
    }
  };

  const refreshUsers = async () => {
    setRefreshing(true);
    await fetchUsers(currentPage);
    setTimeout(() => setRefreshing(false), 500);
  };

  const exportBrandLogos = async () => {
    setExportingLogos(true);
    try {
      await downloadBrandLogoReport("all-brands-with-logos.xlsx", "All Brands", await fetchAllFiltered());
    } catch {
      toast("Could not export brands", "bad");
    } finally {
      setExportingLogos(false);
    }
  };

  // the server's CSV of every row the filters match (streamed there; the page list isn't used)
  const [exporting, setExporting] = useState(false);
  const downloadExcel = async () => {
    setExporting(true);
    try {
      const res = await fetch(`${API_ORIGIN}/api/admin/users/${role}/export.csv?${filterQuery}`, { headers: { Authorization: getAuthHeaders().Authorization } });
      if (!res.ok) throw new Error(res.status === 403 ? "you don't have access to exports." : "the export didn't finish. try again.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${role}_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast(e.message || "the export didn't finish. try again.", "bad");
    } finally {
      setExporting(false);
    }
  };

  const toggleVerification = async (id, e) => {
    e.stopPropagation();
    setTogglingId(id);
    try {
      const res = await fetch(
        `${API_ORIGIN}/api/admin/approve-user/${id}`,
        { method: "POST", headers: getAuthHeaders() }
      );
      if (res.ok) fetchUsers();
    } catch (err) {
      toast("Error updating status");
    } finally {
      setTogglingId(null);
    }
  };

  const viewUserDetails = (userId) => {
    setShowModal(false);
    navigate(`/admin/users/${role}/${userId}`);
  };

  const openUserModal = async (user) => {
    setSelectedUser(user);
    setShowModal(true);
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTop = 0;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await fetchUserCompleteDetails(user);
  };

  const closeModal = () => {
    setShowModal(false);
    setSelectedUser(null);
    setUserDetails({
      offers: [],
      jobs: [],
      applications: [],
      claimedOffers: [],
      savings: [],
      resume: null,
      stats: {}
    });
    document.body.style.overflow = '';
  };

  const fetchUserCompleteDetails = async (user) => {
    setLoadingDetails(true);
    try {
      const token = localStorage.getItem("token");

      let details = {
        offers: [],
        jobs: [],
        applications: [],
        claimedOffers: [],
        savings: [],
        resume: null,
        stats: {}
      };

      if (user.role === 'brand') {
        try {
          const offersRes = await fetch(
            `${API_ORIGIN}/api/offers/brand/${user._id}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const offersData = await offersRes.json();
          details.offers = Array.isArray(offersData) ? offersData : [];

          // Fetch revenue stats for this brand
          try {
            const statsRes = await fetch(
              `${API_ORIGIN}/api/offers/brand/${user._id}/redemptions`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            const statsData = await statsRes.json();
            if (statsData.success) {
              details.stats = statsData.stats;
            }
          } catch (statsErr) {
            console.error("Error fetching brand revenue stats:", statsErr);
          }
        } catch (err) {
          console.error("Error fetching brand details:", err);
        }
      }

      // Students and employers: the API has no per-user admin endpoints for claims, savings, applications,
      // CV or posted jobs (the /my-... endpoints return the logged-in admin's own data), so none are loaded here.

      setUserDetails(details);
    } catch (err) {
      console.error("Error fetching user details:", err);
    } finally {
      setLoadingDetails(false);
    }
  };

  // QR Code Functions
  const generateQRForOffer = async (offer, brandUser, e) => {
    e.stopPropagation();
    setSelectedOfferForQR(offer);
    setGeneratingQR(true);

    try {
      const qrPayload = {
        type: 'offer',
        offerId: offer._id,
        brandId: brandUser._id,
        brandName: brandUser.brandName || brandUser.name || 'Brand',
        offerTitle: offer.title || 'Offer',
        discount: offer.discountPercentage || 0,
        timestamp: new Date().toISOString(),
        isOnline: offer.isOnline || false,
        isInStore: offer.isInStore || false,
        promoCode: offer.promoCode || null
      };

      const qrDataUrl = await QRCode.toDataURL(JSON.stringify(qrPayload), {
        width: 400,
        margin: 2,
        color: {
          dark: TOKEN.ink,
          light: TOKEN.card
        },
        errorCorrectionLevel: 'H'
      });

      setQrImage(qrDataUrl);
      setQrData(qrPayload);
      setShowQRModal(true);
    } catch (err) {
      console.error("Error generating QR code:", err);
      toast("Failed to generate QR code for this offer");
    } finally {
      setGeneratingQR(false);
    }
  };

  const closeQRModal = () => {
    setShowQRModal(false);
    setQrImage(null);
    setQrData(null);
    setSelectedOfferForQR(null);
  };

  const downloadQR = () => {
    if (qrImage) {
      const link = document.createElement('a');
      link.download = `qr-${selectedOfferForQR?.title || 'offer'}-${selectedUser?.brandName || 'brand'}.png`;
      link.href = qrImage;
      link.click();
    }
  };

  const copyQRData = () => {
    if (qrData) {
      navigator.clipboard.writeText(JSON.stringify(qrData, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareQR = async () => {
    if (qrImage) {
      try {
        const response = await fetch(qrImage);
        const blob = await response.blob();
        const file = new File([blob], 'qr-code.png', { type: 'image/png' });

        if (navigator.share) {
          await navigator.share({
            title: `${selectedUser?.brandName || 'Brand'} Discount QR Code`,
            text: `Scan this QR code to get ${selectedOfferForQR?.discountPercentage || 0}% off at ${selectedUser?.brandName || selectedUser?.name || 'Brand'}`,
            files: [file]
          });
        } else {
          await navigator.clipboard.writeText(qrImage);
          toast('QR code copied to clipboard!');
        }
      } catch (err) {
        console.error("Share error:", err);
      }
    }
  };

  // ========== BRAND REDEMPTIONS DRILL-DOWN ==========
  const fetchBrandRedemptions = async (brandId) => {
    setLoadingRedemptions(true);
    try {
      const res = await fetch(
        `${API_ORIGIN}/api/offers/brand/${brandId}/redemptions`,
        { headers: getAuthHeaders() }
      );
      const data = await res.json();
      if (data.success) {
        setBrandRedemptions(Array.isArray(data.redemptions) ? data.redemptions : []);
        setBrandRedemptionStats(data.stats || {});
      } else {
        setBrandRedemptions([]);
        setBrandRedemptionStats({});
        console.error("Failed to load redemptions:", data.message);
      }
    } catch (err) {
      console.error("Error fetching brand redemptions:", err);
      setBrandRedemptions([]);
    } finally {
      setLoadingRedemptions(false);
    }
  };

  const openRedemptionsModal = async (e) => {
    if (e) e.stopPropagation();
    if (!selectedUser || selectedUser.role !== 'brand') return;
    setShowRedemptionsModal(true);
    setRedemptionSearchTerm("");
    setRedemptionFilter("all");
    await fetchBrandRedemptions(selectedUser._id);
  };

  const closeRedemptionsModal = () => {
    setShowRedemptionsModal(false);
    setBrandRedemptions([]);
    setBrandRedemptionStats({
      totalRedemptions: 0,
      totalRevenue: 0,
      totalBill: 0,
      totalSaved: 0,
      uniqueStudents: 0,
      onlineCount: 0,
      inStoreCount: 0,
      onlineSaved: 0,
      inStoreSaved: 0
    });
    setRedemptionSearchTerm("");
    setRedemptionFilter("all");
  };

  const filteredRedemptions = brandRedemptions.filter(r => {
    if (redemptionFilter !== "all" && r.redemptionType !== redemptionFilter) {
      return false;
    }
    if (redemptionSearchTerm) {
      const term = redemptionSearchTerm.toLowerCase().trim();
      return (
        r.studentName?.toLowerCase().includes(term) ||
        r.rollNo?.toLowerCase().includes(term) ||
        r.email?.toLowerCase().includes(term) ||
        r.offerTitle?.toLowerCase().includes(term) ||
        r.promoCode?.toLowerCase().includes(term)
      );
    }
    return true;
  });

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  const getRoleIcon = (role) => <Ico kind={ROLE_ICON[role] || "user"} tone="plain" size={14} />;

  const getRoleColor = (role) => ROLE_TONE[role] || "sand";

  const getReferralLevel = (count) => {
    if (count >= 10) return { level: 'Elite', tone: 'purple', icon: 'trophy' };
    if (count >= 5) return { level: 'Pro', tone: 'orange', icon: 'star' };
    if (count >= 1) return { level: 'Starter', tone: 'blue', icon: 'spark' };
    return { level: 'New', tone: 'sand', icon: 'plus' };
  };

  const handleStatClick = (filterType, value) => {
    setCurrentPage(1);
    if (activeStatFilter === filterType) {
      setActiveStatFilter(null);
      setFilterStatus("all");
      setFilterReferral("all");
    } else {
      setActiveStatFilter(filterType);
      if (filterType === 'verified') {
        setFilterStatus("verified");
        setFilterReferral("all");
      } else if (filterType === 'pending') {
        setFilterStatus("pending");
        setFilterReferral("all");
      } else if (filterType === 'vip') {
        setFilterStatus("all");
        setFilterReferral("all");
      } else if (filterType === 'referrals') {
        setFilterStatus("all");
        setFilterReferral("high");
      }
    }
  };

  const goToPage = (page) => {
    setCurrentPage(page);
    tableContainerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const total = pageData?.total ?? 0;

  // selection for "copy ids"
  const toggleSelected = (id) => setSelectedIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const selectMany = (list, on) => setSelectedIds((prev) => {
    const next = new Set(prev);
    list.forEach((u) => (on ? next.add(u._id) : next.delete(u._id)));
    return next;
  });
  const selectedRows = [...selectedIds].map((id) => knownRows.current.get(id)).filter(Boolean);
  const pendingSelection = role === "student" && can("students.verify")
    ? selectedRows.filter((u) => u.status !== "Verified" && (!u.accountStatus || u.accountStatus === "active"))
    : [];

  const verifySelection = async () => {
    const ids = pendingSelection.map((u) => u._id);
    if (!ids.length || !await confirmDialog(`Verify ${fmtCount(ids.length)} selected pending students in the current results?`, {
      title: "Verify selected students",
      confirmLabel: "Verify students",
      danger: false,
    })) return;
    setBulkVerifying(true);
    let verified = 0, skipped = 0, failed = 0, processed = 0;
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100);
        const response = await fetch(`${API_ORIGIN}/api/admin/students/bulk-verify`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ ids: batch }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Verification request failed.");
        verified += result.verified;
        skipped += result.skipped;
        failed += result.failed;
        processed += batch.length;
      }
      toast(`${fmtCount(verified)} verified, ${fmtCount(skipped)} skipped, ${fmtCount(failed)} failed.`, failed ? "bad" : "ok");
    } catch (error) {
      toast(`${fmtCount(processed)} results received. ${error.message} Refresh before retrying.`, "bad");
    } finally {
      await fetchUsers(currentPage);
      setBulkVerifying(false);
    }
  };

  const allFilteredSelected = total > 0 && allSelectedFor === filterQuery;
  // "select all filtered": every matching account from the server (not just this page)
  const [selectingAll, setSelectingAll] = useState(false);
  const toggleAllFiltered = async () => {
    if (allFilteredSelected) {
      const ids = [...knownRows.current.values()].filter((u) => u._allFor === filterQuery).map((u) => u._id);
      selectMany(ids.map((_id) => ({ _id })), false);
      setAllSelectedFor(null);
      return;
    }
    setSelectingAll(true);
    try {
      const res = await fetch(`${API_ORIGIN}/api/admin/users/${role}/ids?${filterQuery}`, { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.ids)) throw new Error("could not select every row");
      data.ids.forEach((u) => knownRows.current.set(u._id, { ...(knownRows.current.get(u._id) || {}), ...u, _allFor: filterQuery }));
      selectMany(data.ids, true);
      setAllSelectedFor(filterQuery);
      if (data.capped) toast(`the first ${fmtCount(data.total)} were selected (the most at once)`);
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setSelectingAll(false);
    }
  };
  const copySelectedIds = async () => {
    // keep the list's order, so the copied ids read like the table
    const order = [...selectedIds];
    const text = formatIds(order);
    const ok = await copyText(text);
    if (ok) { setCopyFallback(""); toast(`copied ${order.length} id${order.length === 1 ? "" : "s"}`); }
    else { setCopyFallback(text); toast("could not copy automatically: select the text below and copy it"); }
  };
  const uniOptions = role === "student" ? pageData?.facets?.universities || [] : [];
  const cities = role === "student" ? pageData?.facets?.cities || [] : [];
  const clearFilters = () => {
    setSearchTerm("");
    setFilterStatus(initialStatus);
    setFilterReferral("all");
    setFilterUniversity("all");
    setFilterCity("all");
    setActiveStatFilter(null);
    setCurrentPage(1);
  };

  const currentUsers = users;

  const stats = pageData?.stats || { total: 0, verified: 0, pending: 0, vip: 0, totalReferrals: 0, topReferrers: 0, withLogo: 0 };

  // the first load: the page spinner; later loads keep the list on screen (dimmed) while the next page comes
  if (!pageData && loading) {
    return <div className="tdcp k-page"><PageLoading label={`Loading ${role} records...`} /></div>;
  }
  if (!pageData && loadError) {
    return (
      <div className="tdcp k-page" data-screen={`users-${role}`}>
        <PageHeader title={heading || BOARD[role]?.title || title} />
        <EmptyState icon="users" tone="sand" title={`couldn't load the ${noun} list`} text={loadError} action={<Button variant="secondary" onClick={() => fetchUsers(currentPage)}>try again</Button>} />
      </div>
    );
  }

  const offerType = (o, long) => (o.isOnline && o.isInStore ? <Pill tone="purple">Online & In-Store</Pill>
    : o.isOnline ? <Pill tone="blue">{long ? "Online Only" : "Online"}</Pill>
      : o.isInStore ? <Pill tone="green">{long ? "In-Store Only" : "In-Store"}</Pill>
        : long ? <Pill tone="sand">Standard</Pill> : null);

  const sortHead = (field, label) => (
    <button type="button" className="k-th-sort" onClick={() => handleSort(field)} aria-label={`sort by ${label}`}>
      {label}
      {sortField === field && <Ico kind={sortDirection === 'asc' ? 'chevronUp' : 'chevronDown'} tone="plain" size={14} />}
    </button>
  );

  const statCards = [
    { icon: 'users', label: 'Total', value: stats.total, tone: 'green', filter: 'total' },
    { icon: 'checkCircle', label: 'Verified', value: stats.verified, tone: 'blue', filter: 'verified' },
    { icon: 'clock', label: 'Pending', value: stats.pending, tone: 'orange', filter: 'pending' },
    { icon: 'star', label: 'VIP', value: stats.vip, tone: 'pink', filter: 'vip' },
    { icon: 'gift', label: 'Referrals', value: stats.totalReferrals, tone: 'yellow', filter: 'referrals' },
    { icon: 'image', label: 'With Logo', value: stats.withLogo, tone: 'purple', filter: 'logo' },
  ];
  const listLimit = isMobile ? 3 : 5;

  return (
    <div className="tdcp k-page aul" ref={pageWrapperRef} data-screen={`users-${role}`}>
      <PageHeader
        title={heading || BOARD[role]?.title || title}
        sub={BOARD[role] ? BOARD[role].sub(pageData ? stats.total : null) : `all ${role} accounts.`}
        actions={<>
          <Button variant="secondary" icon="refresh" onClick={refreshUsers} loading={refreshing}>Refresh</Button>
          {role === "brand" && can("data.export") && <Button variant="secondary" icon="download" onClick={exportBrandLogos} loading={exportingLogos} disabled={!total}>Export with logos</Button>}
          {can("data.export") && <Button icon="download" onClick={downloadExcel} loading={exporting} disabled={!total}>Export</Button>}
        </>}
      />

      {/* stats: verified, pending, VIP and referrals filter the list */}
      <div className="k-stats aul-stats" style={isTablet ? { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" } : undefined}>
        {statCards.filter((s) => role === 'student' || !['vip', 'referrals'].includes(s.filter)).map((s) => (
          <StatCard
            key={s.filter}
            label={s.label}
            value={s.value}
            icon={s.icon}
            tone={s.tone}
            pressed={activeStatFilter === s.filter}
            onClick={() => handleStatClick(s.filter, s.value)}
          />
        ))}
      </div>

      {/* search and filters */}
      <div className="k-card aul-directory-filters">
        <div className="aul-filter-heading">
          <div>
            <h2>Filter {role === "employee" ? "employers" : `${role}s`}</h2>
            <p aria-live="polite">{loading ? "loading…" : `${fmtCount(total)} of ${fmtCount(stats.total)} accounts`}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={clearFilters} disabled={!searchTerm && filterStatus === initialStatus && filterReferral === "all" && filterUniversity === "all" && filterCity === "all" && !activeStatFilter}>Clear filters</Button>
        </div>
        <div className="k-toolbar">
          <SearchInput
            className="k-grow"
            style={{ maxWidth: 420 }}
            placeholder={isMobile ? "Search..." : `Search by name, email, ${role === 'brand' || role === 'employee' ? 'company or ' : ''}referral code...`}
            aria-label="search users"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <span className="aul-filter-label">Status</span>
          <Segmented
            label="status"
            value={filterStatus}
            onChange={(v) => {
              if (v === "all") { setFilterStatus("all"); setActiveStatFilter(null); setCurrentPage(1); }
              else if (v === "verified") { setFilterStatus("verified"); setActiveStatFilter('verified'); setCurrentPage(1); }
              else { setFilterStatus("pending"); setActiveStatFilter('pending'); setCurrentPage(1); }
            }}
            options={[{ value: "all", label: "All" }, { value: "verified", label: "Verified" }, { value: "pending", label: "Pending" }]}
          />
          {role === "student" && <>
            <span className="aul-filter-label">Referrals</span>
            <Segmented
              label="referrals"
              value={filterReferral}
              onChange={(v) => {
                if (v === "all") { setFilterReferral("all"); setActiveStatFilter(null); setCurrentPage(1); }
                else if (v === "high") { setFilterReferral("high"); setActiveStatFilter('referrals'); setCurrentPage(1); }
                else { setFilterReferral("medium"); setActiveStatFilter(null); setCurrentPage(1); }
              }}
              options={[{ value: "all", label: "All" }, { value: "high", label: "10+" }, { value: "medium", label: "5-9" }]}
            />
          </>}
        </div>
        {role === "student" && (
          <div className="aul-location-filters">
            <div className="k-field">
              <label className="aul-filter-label" htmlFor="aul-city">City</label>
              <Select id="aul-city" value={filterCity} onChange={(e) => setFilterCity(e.target.value)}>
                <option value="all">All cities</option>
                {cities.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
              </Select>
            </div>
            <div className="k-field">
              <label className="aul-filter-label" htmlFor="aul-university">University</label>
              <Select id="aul-university" value={filterUniversity} onChange={(e) => setFilterUniversity(e.target.value)}>
                <option value="all">All universities</option>
                {uniOptions.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
              </Select>
            </div>
          </div>
        )}
      </div>

      {/* copy ids: pick rows (or every row the filters show) and copy them as "ids:id1,id2,..." */}
      <div className="k-toolbar aul-select-bar" role="region" aria-label="selected rows">
        <span aria-live="polite">{selectedIds.size} selected</span>
        <Button size="sm" variant="secondary" onClick={toggleAllFiltered} loading={selectingAll} disabled={total === 0}>
          {allFilteredSelected ? `Unselect all filtered (${fmtCount(total)})` : `Select all filtered (${fmtCount(total)})`}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => { setSelectedIds(new Set()); setAllSelectedFor(null); setCopyFallback(""); }} disabled={selectedIds.size === 0}>Clear</Button>
        <Button size="sm" icon="copy" onClick={copySelectedIds} disabled={selectedIds.size === 0}>Copy ids</Button>
        {role === "student" && can("students.verify") && <Button size="sm" icon="check" loading={bulkVerifying} disabled={!pendingSelection.length || !!togglingId || loading} onClick={verifySelection}>
          Verify selected{pendingSelection.length ? ` (${fmtCount(pendingSelection.length)})` : ""}
        </Button>}
        {canFeatures && <Button size="sm" icon="settings" onClick={() => setBulkOpen(true)} disabled={selectedIds.size === 0}>Features…</Button>}
        {copyFallback && (
          <Input readOnly aria-label="selected ids" value={copyFallback} onFocus={(e) => e.target.select()} className="k-grow" style={{ maxWidth: 520 }} />
        )}
      </div>

      {bulkOpen && (
        <FeatureBulkDialog
          role={role}
          ids={[...selectedIds]}
          nameOf={(id) => { const u = knownRows.current.get(id); return u ? u.brandName || u.companyName || u.name || id : id; }}
          onClose={() => setBulkOpen(false)}
        />
      )}

      {/* table */}
      {loadError && pageData && <ErrorNote text={loadError} onRetry={() => fetchUsers(currentPage)} />}
      {pageData && <Pager label={`${noun}s`} where="top" live page={pageData.page} pages={pageData.pages} total={pageData.total} limit={pageData.pageSize || PER_PAGE} onPage={goToPage} narrow={isMobile} />}
      <div className="k-table-card" ref={tableContainerRef} aria-busy={loading || undefined} style={loading ? { opacity: 0.55, transition: "opacity .15s" } : undefined}>
        <div className="k-table-scroll" role="region" aria-label="Account directory" tabIndex={0}>
          <table className="k-table aul-directory-table" style={{ minWidth: role === "student" ? 875 : 760 }}>
            <colgroup>
              <col className="aul-col-select" />
              <col className="aul-col-name" />
              <col className="aul-col-contact" />
              {["student", "brand", "employee"].includes(role) && <col />}
              {role === "student" && <col className="aul-col-referral" />}
              <col className="aul-col-status" />
              <col className="aul-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th style={{ width: 40, textAlign: 'center' }}>
                  <input type="checkbox" aria-label="select every row on this page" checked={currentUsers.length > 0 && currentUsers.every((u) => selectedIds.has(u._id))} onChange={(e) => selectMany(currentUsers, e.target.checked)} disabled={currentUsers.length === 0} />
                </th>
                <th>{sortHead('name', 'user')}</th>
                <th>{sortHead('email', 'contact')}</th>
                {(role === "brand" || role === "employee") && <th>{sortHead('brandName', 'company')}</th>}
                {role === "student" && <th>{sortHead('university', 'university / city')}</th>}
                {role === "student" && <th>{sortHead('referralCount', 'referral')}</th>}
                <th>{sortHead('status', 'status')}</th>
                <th style={{ textAlign: 'center' }}>actions</th>
              </tr>
            </thead>
            {currentUsers.length > 0 && (
              <tbody>
                {currentUsers.map((u) => {
                  const referralLevel = getReferralLevel(u.referralCount);
                  const isTop = role === "student" && u.referralCount >= 10;
                  const verified = u.status === "Verified";
                  return (
                    <tr key={u._id} className={`clickable${isTop ? " aul-top" : ""}`} onClick={() => openUserModal(u)}>
                      <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`select ${u.name || u.email || "user"}`} checked={selectedIds.has(u._id)} onChange={() => toggleSelected(u._id)} />
                      </td>
                      <td>
                        <div className="aul-user">
                          <span className="aul-avatar">
                            {u.name?.charAt(0).toUpperCase() || '?'}
                            {isTop && <span className="aul-crown"><Ico kind="star" tone="yellow" size={16} /></span>}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="aul-name">{u.name}</div>
                            <div className="aul-sub">{role === "student" ? "" : u.role}{u.isAlumni ? ' • Alumni' : ''}</div>
                            {role === "employee" && companyStatus && (
                              <Pill tone={companyStatus[u._id]?.status === "approved" ? "green" : "sand"} title={companyStatus[u._id]?.companyName || ""}>
                                {companyStatus[u._id]?.status === "approved" ? "company verified" : "company not verified"}
                              </Pill>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="aul-line"><Ico kind="mail" tone="plain" size={14} />{u.email}</div>
                        {u.phone && <div className="aul-line aul-sub"><Ico kind="phone" tone="plain" size={13} />{u.phone}</div>}
                      </td>
                      {(role === "brand" || role === "employee") && (
                        <td>
                          <div className="aul-user">
                            {u.logo && <img className="aul-logo" src={u.logo} alt="" onError={(e) => { e.currentTarget.hidden = true; }} />}
                            <span className="aul-name">{u.brandName || u.companyName || "Company not set"}</span>
                          </div>
                        </td>
                      )}
                      {role === "student" && (
                        <td>
                          <div className="aul-university">{u.university?.name || u.universityName || "University not set"}</div>
                          {u.city?.trim() && <div className="aul-line aul-sub aul-student-city"><Ico kind="pin" tone="plain" size={13} />{u.city.trim()}</div>}
                          {u.rollNo && <div className="aul-line aul-sub">#{u.rollNo}</div>}
                        </td>
                      )}
                      {role === "student" && (
                        <td>
                          <div className="aul-line"><Ico kind="link" tone="plain" size={13} /><code className="aul-code">{u.referralCode || 'N/A'}</code></div>
                          <div className="aul-line" style={{ marginTop: 6 }}>
                            <Pill tone={referralLevel.tone}><b>{u.referralCount || 0}</b><Ico kind={referralLevel.icon} tone="plain" size={12} />{referralLevel.level}</Pill>
                            {isTop && <Pill tone="purple"><Ico kind="flame" tone="plain" size={12} />Top</Pill>}
                          </div>
                        </td>
                      )}
                      <td>
                        <Pill tone={verified ? "green" : "orange"} dot>{verified ? "Verified" : "Pending"}</Pill>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div className="aul-actions">
                          <IconButton
                            icon="eye"
                            label="View Full Profile"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              viewUserDetails(u._id);
                            }}
                          />
                          {can("students.verify") && <button
                            type="button"
                            className={`k-icon-btn sm ${verified ? "danger" : "success"}`}
                            onClick={(e) => toggleVerification(u._id, e)}
                            disabled={bulkVerifying || togglingId === u._id}
                            title={verified ? "Revoke Access" : "Approve User"}
                            aria-label={verified ? "Revoke Access" : "Approve User"}
                          >
                            {togglingId === u._id ? <Spinner size="sm" /> : <Ico kind={verified ? "xCircle" : "check"} tone="plain" size={15} />}
                          </button>}
                          <IconButton
                            icon="chevronRight"
                            label="View Details"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              openUserModal(u);
                            }}
                          />
                          {u.role === "student" && can("students.delete") && (
                            <IconButton
                              icon="trash"
                              label={`Delete ${u.name || "student"}`}
                              size="sm"
                              variant="danger"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteId(u._id);
                              }}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
        {currentUsers.length === 0 && !loading && !loadError && (
          stats.total
            ? <EmptyState icon="search" tone="sand" title="no account matches" text="try another search or clear the filters." action={<Button variant="secondary" onClick={clearFilters}>clear filters</Button>} />
            : <EmptyState icon="users" tone="sand" title="No users found" text={`No ${role} users registered yet`} />
        )}

        {/* pagination */}
        {pageData && pageData.pages > 1 && <Pager label={`${noun}s`} where="bottom" page={pageData.page} pages={pageData.pages} total={pageData.total} limit={pageData.pageSize || PER_PAGE} onPage={goToPage} narrow={isMobile} />}
      </div>

      {/* user details */}
      <Modal
        open={showModal && !!selectedUser}
        onClose={closeModal}
        size="lg"
        title={selectedUser?.name}
        sub={selectedUser ? `${selectedUser.role} • ${selectedUser.email}` : undefined}
        footer={<>
          <Button variant="secondary" onClick={closeModal}>Close</Button>
          {selectedUser && ["brand", "employee", "traveler"].includes(selectedUser.role)
            && (!selectedUser.accountStatus || selectedUser.accountStatus === "active")
            && (selectedUser.role !== "brand" || selectedUser.brandApprovalStatus === "approved")
            && <PartnerPortalAccess portal={selectedUser.role} targetId={selectedUser._id} name={selectedUser.brandName || selectedUser.companyName || selectedUser.name} />}
          <Button iconRight="chevronRight" onClick={() => viewUserDetails(selectedUser._id)}>View Full Profile</Button>
        </>}
      >
        {selectedUser && (
          <div ref={modalRef} className="aul-modal">
            <div ref={modalBodyRef} />
            {loadingDetails ? (
              <PageLoading label="Loading user details..." minHeight={220} />
            ) : (
              <>
                <div className="aul-who aul-details-header">
                  <span className="aul-avatar lg">
                    {selectedUser.logo ? (
                      <img
                        src={selectedUser.logo}
                        alt="Logo"
                        onError={(e) => {
                          e.target.style.display = 'none';
                          e.target.parentElement.textContent = selectedUser.name?.charAt(0).toUpperCase() || 'U';
                        }}
                      />
                    ) : (
                      selectedUser.name?.charAt(0).toUpperCase() || 'U'
                    )}
                  </span>
                  <div className="aul-quick">
                    {selectedUser.role === "student" && <div><b>{selectedUser.referralCount || 0}</b><span>Referrals</span></div>}
                    <div><Pill tone={selectedUser.status === 'Verified' ? 'green' : 'orange'} dot>{selectedUser.status}</Pill><span>Status</span></div>
                    {selectedUser.role === "student" && <div><b>{selectedUser.isVip ? <Ico kind="star" tone="yellow" size={26} /> : '–'}</b><span>VIP</span></div>}
                    <div><b>{selectedUser.role}</b><span>Role</span></div>
                  </div>
                </div>

                <div className="aul-grid">
                  <Card title={selectedUser.role === "student" ? "Student contact" : "Account contact"} icon="user" tone="blue">
                    <Facts rows={[
                      ["Full Name", selectedUser.name],
                      ["Email", selectedUser.email],
                      ["Phone", selectedUser.phone || 'N/A'],
                      ["Address", selectedUser.address || 'N/A'],
                      ["City", selectedUser.city],
                      ["Location", selectedUser.location || 'N/A'],
                      ...(selectedUser.logo ? [["Logo", <img key="logo" src={selectedUser.logo} alt="Logo" className="aul-logo lg" onError={(e) => { e.target.style.display = 'none'; }} />]] : []),
                    ]} />
                  </Card>

                  {(selectedUser.role === "brand" || selectedUser.role === "employee") && (
                    <Card title={selectedUser.role === "brand" ? "Brand details" : "Employer details"} icon="store" tone="purple">
                      <Facts rows={[
                        ["Name", selectedUser.brandName || selectedUser.companyName || selectedUser.name],
                        ...(selectedUser.role === "brand" ? [["Brand approval", selectedUser.brandApprovalStatus]] : [["Company verification", companyStatus?.[selectedUser._id]?.status]]),
                        ["Website", selectedUser.websiteUrl],
                        ...(selectedUser.role === "brand" && selectedUser.category ? [["Category", selectedUser.category]] : []),
                        ["Role", <Pill key="role" tone={getRoleColor(selectedUser.role)}>{getRoleIcon(selectedUser.role)}{selectedUser.role}</Pill>],
                      ]} />
                    </Card>
                  )}

                  {selectedUser.role === "student" && (
                    <Card title="Academic Information" icon="grad" tone="blue">
                      <Facts rows={[
                        ["University", (selectedUser.university?.name || selectedUser.universityName || 'N/A')],
                        ["Roll No", selectedUser.rollNo || 'N/A'],
                        ["Alumni", selectedUser.isAlumni ? 'Yes' : 'No'],
                      ]} />
                    </Card>
                  )}

                  {selectedUser.role === "student" && (
                    <Card title="Referral Information" icon="link" tone="orange">
                      <Facts rows={[
                        ["Referral Code", <code key="code" className="aul-code">{selectedUser.referralCode || 'N/A'}</code>],
                        ["Referral Count", <span key="count" className="aul-line" style={{ justifyContent: "flex-end" }}>{selectedUser.referralCount || 0}{selectedUser.referralCount >= 10 && <Ico kind="flame" tone="red" size={22} />}</span>],
                        ["Referral Level", <Pill key="level" tone={getReferralLevel(selectedUser.referralCount).tone}><Ico kind={getReferralLevel(selectedUser.referralCount).icon} tone="plain" size={12} />{getReferralLevel(selectedUser.referralCount).level}</Pill>],
                        ["Referred By", selectedUser.referredBy?.name || 'None'],
                      ]} />
                    </Card>
                  )}

                  {selectedUser.role === "brand" && (
                    <Card title="Revenue & Redemptions" icon="chart" tone="green" style={{ gridColumn: "1 / -1" }}>
                      <div className="k-stats aul-rev">
                        <StatCard label="Total Revenue" value={`₨ ${(userDetails.stats?.totalRevenue || 0).toLocaleString()}`} sub={`From ${userDetails.stats?.totalRedemptions || 0} redemptions`} icon="chart" tone="green" onClick={openRedemptionsModal} />
                        <StatCard label="Total Saved" value={`₨ ${(userDetails.stats?.totalSaved || 0).toLocaleString()}`} sub="By students" icon="gift" tone="yellow" />
                        <StatCard label="Students" value={userDetails.stats?.uniqueStudents || 0} sub="Unique redeemers" icon="users" tone="blue" />
                        <StatCard label="Online / Store" value={`${userDetails.stats?.onlineCount || 0} / ${userDetails.stats?.inStoreCount || 0}`} sub="Redemptions" icon="store" tone="purple" />
                      </div>
                      <p className="aul-hint">Click on "Total Revenue" to see all students who redeemed</p>
                    </Card>
                  )}

                  {selectedUser.role === "brand" && userDetails.offers && userDetails.offers.length > 0 && (
                    <Card title={`Brand Offers (${userDetails.offers.length})`} icon="gift" tone="yellow" style={{ gridColumn: "1 / -1" }}>
                      <div className="aul-list">
                        {userDetails.offers.slice(0, listLimit).map((offer, i) => (
                          <div key={i} className="aul-item">
                            <div className="aul-item-main">
                              <b>{offer.title}</b>
                              <span className="aul-ok">{offer.discountPercentage}% off</span>
                              <span className="aul-sub">{offer.claimedBy?.length || 0} claims</span>
                            </div>
                            <div className="aul-item-side">
                              {offerType(offer, false)}
                              <Button
                                size="sm"
                                variant="secondary"
                                icon="qr"
                                loading={generatingQR && selectedOfferForQR?._id === offer._id}
                                disabled={generatingQR}
                                onClick={(e) => generateQRForOffer(offer, selectedUser, e)}
                                title="Generate QR Code for this offer"
                              >
                                QR
                              </Button>
                            </div>
                          </div>
                        ))}
                        {userDetails.offers.length > listLimit && <div className="aul-more">+{userDetails.offers.length - listLimit} more</div>}
                      </div>
                    </Card>
                  )}

                  {selectedUser.role === "employee" && userDetails.jobs && userDetails.jobs.length > 0 && (
                    <Card title={`Jobs Posted (${userDetails.jobs.length})`} icon="briefcase" tone="green" style={{ gridColumn: "1 / -1" }}>
                      <div className="aul-list">
                        {userDetails.jobs.slice(0, listLimit).map((job, i) => (
                          <div key={i} className="aul-item">
                            <b>{job.title}</b>
                            <Pill tone={job.active ? "green" : "red"} dot>{job.active ? 'Active' : 'Inactive'}</Pill>
                            <span className="aul-sub">{job.totalApplications || 0} applications</span>
                          </div>
                        ))}
                        {userDetails.jobs.length > listLimit && <div className="aul-more">+{userDetails.jobs.length - listLimit} more</div>}
                      </div>
                    </Card>
                  )}

                  {selectedUser.role === "student" && userDetails.claimedOffers && userDetails.claimedOffers.length > 0 && (
                    <Card title={`Claimed Discounts (${userDetails.claimedOffers.length})`} icon="ticket" tone="pink" style={{ gridColumn: "1 / -1" }}>
                      <div className="aul-list">
                        {userDetails.claimedOffers.slice(0, listLimit).map((offer, i) => (
                          <div key={i} className="aul-item">
                            <b>{offer.title}</b>
                            <span className="aul-sub">{offer.brand?.name || 'Brand'}</span>
                            <span className="aul-ok">{offer.discountPercentage}% off</span>
                          </div>
                        ))}
                        {userDetails.claimedOffers.length > listLimit && <div className="aul-more">+{userDetails.claimedOffers.length - listLimit} more</div>}
                      </div>
                    </Card>
                  )}

                  {selectedUser.role === "student" && userDetails.applications && userDetails.applications.length > 0 && (
                    <Card title={`Job Applications (${userDetails.applications.length})`} icon="file" tone="blue" style={{ gridColumn: "1 / -1" }}>
                      <div className="aul-list">
                        {userDetails.applications.slice(0, listLimit).map((app, i) => (
                          <div key={i} className="aul-item">
                            <b>{app.jobId?.title || 'Job'}</b>
                            <Pill tone={APP_TONE[app.status] || "sand"}>{app.status || 'Pending'}</Pill>
                          </div>
                        ))}
                        {userDetails.applications.length > listLimit && <div className="aul-more">+{userDetails.applications.length - listLimit} more</div>}
                      </div>
                    </Card>
                  )}

                  <Card title={selectedUser.role === "traveler" ? "Traveler account" : "Account history"} icon="calendar" tone="sand" style={{ gridColumn: "1 / -1" }}>
                    <Facts rows={[
                      ["Joined", new Date(selectedUser.createdAt).toLocaleString()],
                      ["Last Updated", new Date(selectedUser.updatedAt).toLocaleString()],
                    ]} />
                  </Card>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* offer QR code */}
      <Modal
        open={showQRModal && !!qrImage && !!selectedOfferForQR}
        onClose={closeQRModal}
        icon="qr"
        tone="yellow"
        title={`QR Code - ${selectedUser?.brandName || 'Brand'}`}
        sub={selectedOfferForQR ? `${selectedOfferForQR.title} • ${selectedOfferForQR.discountPercentage}% OFF` : undefined}
        footer={<>
          <Button variant="secondary" icon="copy" onClick={copyQRData}>{copied ? 'Copied!' : 'Copy Data'}</Button>
          <Button variant="secondary" icon="share" onClick={shareQR}>Share</Button>
          <Button icon="download" onClick={downloadQR}>Download</Button>
        </>}
      >
        {selectedOfferForQR && (
          <>
            <div className="aul-qr"><img src={qrImage} alt="QR Code" /></div>
            <div className="k-card pad" style={{ padding: "6px 18px" }}>
              <Facts rows={[
                ["Brand", selectedUser?.brandName || selectedUser?.name || 'Brand'],
                ["Offer", selectedOfferForQR.title],
                ["Discount", <b key="d">{selectedOfferForQR.discountPercentage}% OFF</b>],
                ["Type", offerType(selectedOfferForQR, true)],
                ...(selectedOfferForQR.promoCode ? [["Promo Code", <code key="p" className="aul-code">{selectedOfferForQR.promoCode}</code>]] : []),
              ]} />
            </div>
            <div className="k-note">
              <b>Students can scan this QR code to claim this discount</b>
              <div className="aul-sub">The QR code contains all necessary information for verification</div>
            </div>
          </>
        )}
      </Modal>

      {/* brand redemptions */}
      <Modal
        open={showRedemptionsModal && !!selectedUser}
        onClose={closeRedemptionsModal}
        size="xl"
        icon="chart"
        tone="green"
        title="Revenue Details"
        sub={selectedUser ? `${selectedUser.brandName || selectedUser.name} • All students who redeemed` : undefined}
        footer={<>
          <span className="aul-sub" style={{ marginRight: "auto", alignSelf: "center" }}>
            Showing <b>{filteredRedemptions.length}</b> of <b>{brandRedemptions.length}</b> redemptions
          </span>
          <Button onClick={closeRedemptionsModal}>Close</Button>
        </>}
      >
        <div className="k-stats">
          <StatCard label="Net revenue" value={`₨ ${(brandRedemptionStats.totalRevenue || 0).toLocaleString()}`} icon="chart" tone="green" />
          <StatCard label="Total bills" value={`₨ ${(brandRedemptionStats.totalBill || 0).toLocaleString()}`} icon="receipt" tone="blue" />
          <StatCard label="Student saved" value={`₨ ${(brandRedemptionStats.totalSaved || 0).toLocaleString()}`} icon="gift" tone="yellow" />
          <StatCard label="Students" value={brandRedemptionStats.uniqueStudents || 0} icon="users" tone="purple" />
        </div>
        <div className="k-toolbar">
          <SearchInput
            className="k-grow"
            placeholder="Search by name, roll no, promo code..."
            aria-label="search redemptions"
            value={redemptionSearchTerm}
            onChange={(e) => setRedemptionSearchTerm(e.target.value)}
          />
          <Segmented
            label="redemption type"
            value={redemptionFilter}
            onChange={setRedemptionFilter}
            options={[{ value: 'all', label: 'All' }, { value: 'qr', label: 'In-Store' }, { value: 'promo', label: 'Online' }]}
          />
        </div>
        {loadingRedemptions ? (
          <PageLoading label="Loading redemptions..." minHeight={200} />
        ) : filteredRedemptions.length === 0 ? (
          <EmptyState icon="coin" tone="sand" title="No redemptions found" text={redemptionSearchTerm ? 'Try a different search' : 'No students have redeemed yet'} />
        ) : (
          <div className="k-table-card">
            <div className="k-table-scroll">
              <table className="k-table" style={{ minWidth: 720 }}>
                <thead>
                  <tr><th>#</th><th>student</th><th>type</th><th>bill</th><th>saved</th><th>paid</th><th>date</th></tr>
                </thead>
                <tbody>
                  {filteredRedemptions.map((r, i) => {
                    const { tone: ptone, label: plabel } = redemptionPlace(r.platform);
                    return (
                      <tr key={i}>
                        <td className="aul-sub">{i + 1}</td>
                        <td>
                          <div className="aul-name">{r.rollNo !== 'N/A' ? r.rollNo : r.studentName}</div>
                          <div className="aul-sub">
                            {r.studentName}
                            {r.university && r.university !== 'N/A' && ` • ${r.university}`}
                          </div>
                          {r.email && <div className="aul-sub">{r.email}</div>}
                        </td>
                        <td>
                          {r.redemptionType === 'promo' ? (
                            <div>
                              <Pill tone={ptone}><Ico kind="globe" tone="plain" size={12} />{plabel}</Pill>
                              {r.promoCode && <div><code className="aul-code">{r.promoCode}</code></div>}
                            </div>
                          ) : (
                            <Pill tone="yellow"><Ico kind="store" tone="plain" size={12} />In-Store</Pill>
                          )}
                          <div className="aul-sub aul-ellipsis">{r.offerTitle}</div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>₨ {(r.bill || 0).toLocaleString()}</td>
                        <td><Pill tone="green">₨ {(r.saved || 0).toLocaleString()}</Pill></td>
                        <td className="aul-ok" style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>₨ {(r.paid || 0).toLocaleString()}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div>
                            {new Date(r.date).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </div>
                          <div className="aul-sub">
                            {new Date(r.date).toLocaleTimeString('en-US', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {deleteId && (
        <DeleteAccountDialog
          userId={deleteId}
          onClose={() => setDeleteId(null)}
          onDeleted={() => {
            knownRows.current.delete(deleteId);
            setSelectedIds((prev) => { const next = new Set(prev); next.delete(deleteId); return next; });
            setDeleteId(null);
            fetchUsers(currentPage);
          }}
        />
      )}
    </div>
  );
}

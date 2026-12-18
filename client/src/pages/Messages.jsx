import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { Ban, ChevronLeft, Flag, Image as ImageIcon, MessageCircle, Search, Send, Star, Tag, Trash2, User, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { ConversationListSkeleton } from '../components/LoadingSkeletons';
import { InlineLoadError } from '../components/AsyncState';

const getConversationListingImage = (images) => {
  if (Array.isArray(images)) return images[0] || '';
  if (typeof images !== 'string' || !images.trim()) return '';
  try {
    const parsed = JSON.parse(images);
    return Array.isArray(parsed) ? (parsed[0] || '') : '';
  } catch {
    return images;
  }
};

const SUGGESTED_MESSAGES = [
  'messages.suggestion_available',
  'messages.suggestion_details',
  'messages.suggestion_viewing',
];

const Messages = () => {
  const { t, formatCurrency, formatDate, formatTime } = useLanguage();
  const { user } = useAuth();
  const location = useLocation();
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState(false);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [activeConversation, setActiveConversation] = useState(null);
  const activeConversationRef = useRef(activeConversation);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  // Keep the latest draft synchronously available to the send handler. This avoids
  // relying on a React render having completed before a fast mobile tap.
  const inputDraftRef = useRef('');
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState('');
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [isOtherOnline, setIsOtherOnline] = useState(false);
  const typingTimeoutRef = useRef(null);
  const lastMessageIdRef = useRef(null);
  const sendingMessageRef = useRef(false);
  const [offerAmount, setOfferAmount] = useState('');
  const [showOfferSheet, setShowOfferSheet] = useState(false);
  const [counterOfferId, setCounterOfferId] = useState(null);
  const [counterOfferAmount, setCounterOfferAmount] = useState('');
  const [offers, setOffers] = useState([]);
  const [sale, setSale] = useState(null);
  const [showSaleCancellation, setShowSaleCancellation] = useState(false);
  const [saleCancellationReason, setSaleCancellationReason] = useState('');
  const [saleCancellationDetails, setSaleCancellationDetails] = useState('');
  const [reviews, setReviews] = useState([]);
  const [listingStatus, setListingStatus] = useState(null);
  const [purchaseInProgress, setPurchaseInProgress] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [reportingMessage, setReportingMessage] = useState(null);
  const [messageReportReason, setMessageReportReason] = useState('');
  const [messageReportDetails, setMessageReportDetails] = useState('');
  const [messageReportSubmitting, setMessageReportSubmitting] = useState(false);
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  const loadConversations = useCallback(() => {
    return api.get('/messages/conversations')
      .then((res) => { setConversations(res.data.conversations || []); setConversationsError(false); })
      .catch(() => { setConversationsError(true); toast.error(t('messages.failed_conversations')); })
      .finally(() => setConversationsLoading(false));
  }, [t]);

  const loadConversationData = useCallback(async (conversation) => {
    if (!conversation?.other_user_id
      || (conversation.type === 'admin' ? !conversation.admin_conversation_id : !conversation.listing_id)) {
      console.error('Invalid conversation for loadConversationData:', conversation);
      return;
    }
    try {
      const response = conversation.type === 'admin'
        ? await api.get(`/messages/admin-conversations/${conversation.admin_conversation_id}`)
        : await api.get(`/messages/conversation/${conversation.listing_id}?otherUserId=${conversation.other_user_id}`);
      const loadedMessages = response.data.messages || [];
      setMessages(loadedMessages);
      lastMessageIdRef.current = loadedMessages[loadedMessages.length - 1]?.id || null;
      setOffers(response.data.offers || []);
      setSale(response.data.sale || null);
      setReviews(response.data.reviews || []);
      setListingStatus(response.data.listing_status || null);
      setPurchaseInProgress(Boolean(response.data.purchase_in_progress));
    } catch (err) {
      console.error('loadConversationData error:', err);
      throw err;
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Keep the receiver's chat synchronized through an authenticated SSE stream.
  // HTTP remains the send path; SSE is a lightweight server-push channel.
  useEffect(() => {
    if (!user?.id) return undefined;
    let stopped = false;
    let retryDelay = 1000;
    let controller;

    const connect = async () => {
      while (!stopped) {
        controller = new AbortController();
        try {
          const token = localStorage.getItem('token');
          const base = (api.defaults.baseURL || '/api').replace(/\/$/, '');
          const response = await fetch(`${base}/messages/events`, {
            headers: { Authorization: token ? `Bearer ${token}` : '' },
            signal: controller.signal,
          });
          if (!response.ok || !response.body) throw new Error('Live message connection unavailable');
          retryDelay = 1000;
          await loadConversations();
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (!stopped) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split('\n\n');
            buffer = frames.pop() || '';
            for (const frame of frames) {
              const dataLine = frame.split('\n').find((line) => line.startsWith('data:'));
              if (!dataLine) continue;
              try {
                const event = JSON.parse(dataLine.slice(5).trim());
                const incoming = event.message;
                if (!incoming) continue;
                const currentConversation = activeConversationRef.current;
                const matchesActive = currentConversation && (
                  event.type === 'admin'
                    ? currentConversation.type === 'admin'
                      && currentConversation.admin_conversation_id === event.admin_conversation_id
                    : currentConversation.type !== 'admin'
                      && String(currentConversation.listing_id) === String(event.listing_id)
                      && String(currentConversation.other_user_id) === String(incoming.sender_id)
                );
                if (matchesActive) {
                  setMessages((current) => current.some((item) => item.id === incoming.id)
                    ? current
                    : [...current, incoming]);
                  lastMessageIdRef.current = incoming.id;
                }
                loadConversations().catch(() => {});
              } catch {
                // Ignore malformed frames; the periodic sync remains a safety net.
              }
            }
          }
        } catch (error) {
          if (stopped || error.name === 'AbortError') break;
        }
        if (!stopped) {
          await new Promise((resolve) => window.setTimeout(resolve, retryDelay));
          retryDelay = Math.min(retryDelay * 2, 15000);
        }
      }
    };

    connect();
    return () => {
      stopped = true;
      controller?.abort();
    };
  }, [user?.id, loadConversations]);

  useEffect(() => {
    if (!attachmentFile) {
      setAttachmentPreview('');
      return undefined;
    }
    const previewUrl = URL.createObjectURL(attachmentFile);
    setAttachmentPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [attachmentFile]);

  const stateProcessedRef = useRef(false);

  useEffect(() => {
    stateProcessedRef.current = false;
  }, [location.pathname]);

  useEffect(() => {
    const target = location.state?.conversation;
    if (!target || !user?.id) return;
    if (stateProcessedRef.current) return;

    const isBuyer = target.buyer_id === user.id;
    const conversation = target.type === 'admin' ? target : {
      ...target,
      other_user_id: isBuyer ? target.seller_id : target.buyer_id,
      other_user_name: isBuyer ? target.seller_name : target.buyer_name,
      other_user_avatar: isBuyer ? target.seller_avatar : target.buyer_avatar,
    };

    console.log('Processing state conversation:', conversation);
    stateProcessedRef.current = true;
    setActiveConversation(conversation);
    setConversationLoading(true);
    setMessages([]);
    lastMessageIdRef.current = null;
    lastMessageIdRef.current = null;
    setOffers([]);
    setSale(null);
    setReviews([]);
    setPurchaseInProgress(false);
    loadConversationData(conversation)
      .catch((err) => {
        console.error('loadConversationData from state failed:', err);
        toast.error(t('messages.failed_messages'));
      })
      .then(() => loadConversations())
      .finally(() => setConversationLoading(false));
  }, [location.state, user?.id, loadConversationData, loadConversations]);

  const selectConversation = useCallback((conversation) => {
    console.log('selectConversation called with:', conversation);
    if (!conversation?.other_user_id
      || (conversation.type === 'admin' ? !conversation.admin_conversation_id : !conversation.listing_id)) {
      console.error('Invalid conversation object:', conversation);
      return;
    }
    setActiveConversation(conversation);
    setConversationLoading(true);
    setMessages([]);
    setOffers([]);
    setSale(null);
    setReviews([]);
    setPurchaseInProgress(false);
    loadConversationData(conversation)
      .catch((err) => {
        console.error('loadConversationData failed:', err);
        toast.error(t('messages.failed_messages'));
      })
      .then(() => loadConversations())
      .finally(() => setConversationLoading(false));
  }, [loadConversationData, loadConversations, t]);

  useEffect(() => {
    if (!activeConversation) return;
    let requestPending = false;
    let errorNotified = false;
    // SSE delivers new messages immediately. Keep a low-frequency safety sync
    // for reconnects and workflow state, rather than repeatedly reloading the inbox.
    const intervalId = window.setInterval(async () => {
      if (requestPending || !activeConversation || document.visibilityState !== 'visible') return;
      requestPending = true;
      try {
        const isAdminConversation = activeConversation.type === 'admin';
        const baseUrl = isAdminConversation
          ? `/messages/admin-conversations/${activeConversation.admin_conversation_id}`
          : `/messages/conversation/${activeConversation.listing_id}`;
        if (lastMessageIdRef.current) {
          const suffix = isAdminConversation
            ? `?afterMessageId=${encodeURIComponent(lastMessageIdRef.current)}`
            : `?otherUserId=${encodeURIComponent(activeConversation.other_user_id)}&afterMessageId=${encodeURIComponent(lastMessageIdRef.current)}`;
          const incremental = await api.get(`${baseUrl}${suffix}`);
          const newMessages = incremental.data.messages || [];
          if (newMessages.length) {
            setMessages((currentMessages) => {
              const existingIds = new Set(currentMessages.map((message) => message.id));
              return [...currentMessages, ...newMessages.filter((message) => !existingIds.has(message.id))];
            });
            lastMessageIdRef.current = newMessages[newMessages.length - 1].id;
          }
        } else {
          await loadConversationData(activeConversation);
        }
        if (!isAdminConversation) {
          const workflow = await api.get(`${baseUrl}?otherUserId=${encodeURIComponent(activeConversation.other_user_id)}&workflowOnly=true`);
          setOffers(workflow.data.offers || []);
          setSale(workflow.data.sale || null);
          setReviews(workflow.data.reviews || []);
          setListingStatus(workflow.data.listing_status || null);
          setPurchaseInProgress(Boolean(workflow.data.purchase_in_progress));
        }
        errorNotified = false;
      } catch {
        if (!errorNotified) {
          toast.error(t('messages.failed_messages'));
          errorNotified = true;
        }
      } finally {
        requestPending = false;
      }
    }, 30000);
    return () => window.clearInterval(intervalId);
  }, [activeConversation, loadConversationData, loadConversations, t]);

  const handleMessageInput = (value) => {
    inputDraftRef.current = value;
    setInput(value);
    if (!activeConversation || activeConversation.type === 'admin') return;
    api.post('/messages/typing', {
      listing_id: activeConversation.listing_id,
      other_user_id: activeConversation.other_user_id,
      is_typing: Boolean(value.trim()),
    }).catch(() => {});
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      typingTimeoutRef.current = window.setTimeout(() => {
        api.post('/messages/typing', {
          listing_id: activeConversation.listing_id,
          other_user_id: activeConversation.other_user_id,
          is_typing: false,
        }).catch(() => {});
      }, 1400);
    }
  };

  const handleAttachmentChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      toast.error(t('messages.image_invalid_type'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('messages.image_too_large'));
      return;
    }
    setAttachmentFile(file);
  };

  const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  useEffect(() => {
    if (!activeConversation || activeConversation.type === 'admin') {
      setIsOtherTyping(false);
      setIsOtherOnline(false);
      return undefined;
    }
    let cancelled = false;
    const refreshLiveStatus = async () => {
      try {
        const [typing, presence] = await Promise.all([
          api.get('/messages/typing', { params: {
            listing_id: activeConversation.listing_id,
            other_user_id: activeConversation.other_user_id,
          } }),
          api.get(`/messages/presence/${encodeURIComponent(activeConversation.other_user_id)}`),
        ]);
        if (!cancelled) {
          setIsOtherTyping(Boolean(typing.data.is_typing));
          setIsOtherOnline(Boolean(presence.data.is_online));
        }
      } catch {
        if (!cancelled) {
          setIsOtherTyping(false);
          setIsOtherOnline(false);
        }
      }
    };
    refreshLiveStatus();
    const intervalId = window.setInterval(refreshLiveStatus, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      api.post('/messages/typing', {
        listing_id: activeConversation.listing_id,
        other_user_id: activeConversation.other_user_id,
        is_typing: false,
      }).catch(() => {});
    };
  }, [activeConversation]);

  const refreshWorkflow = useCallback(() => {
    if (activeConversation) loadConversationData(activeConversation);
  }, [activeConversation, loadConversationData]);

  const deleteConversation = async (conversation, event) => {
    event?.stopPropagation();
    if (!window.confirm(t('messages.delete_confirm', { name: conversation.other_user_name || t('messages.user') }))) return;
    try {
      const type = conversation.type === 'admin' ? 'admin' : 'listing';
      const id = type === 'admin' ? conversation.admin_conversation_id : `${conversation.listing_id}:${conversation.other_user_id}`;
      await api.delete(`/messages/conversations/${type}/${encodeURIComponent(id)}`);
      const matches = (item) => item.type === conversation.type && (type === 'admin'
        ? item.admin_conversation_id === conversation.admin_conversation_id
        : item.listing_id === conversation.listing_id && item.other_user_id === conversation.other_user_id);
      setConversations((items) => items.filter((item) => !matches(item)));
      if (activeConversation && matches(activeConversation)) {
        setActiveConversation(null);
        setMessages([]);
      }
      toast.success(t('messages.deleted'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('messages.delete_failed'));
    }
  };

  const blockConversationUser = async () => {
    if (!activeConversation || !window.confirm(`Block ${activeConversation.other_user_name}? They will no longer be able to message you.`)) return;
    setBlockSubmitting(true);
    try {
      await api.post(`/users/${encodeURIComponent(activeConversation.other_user_id)}/block`);
      setConversations((items) => items.filter((item) => item.other_user_id !== activeConversation.other_user_id));
      setActiveConversation(null);
      toast.success('User blocked.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not block this user.');
    } finally { setBlockSubmitting(false); }
  };

  const makeOffer = async (event) => {
    event.preventDefault();
    if (!activeConversation || !offerAmount) return;
    setWorkflowLoading(true);
    try {
      try {
        const response = await api.post(`/messages/conversation/${activeConversation.listing_id}/offers`, {
          amount: offerAmount,
          other_user_id: activeConversation.other_user_id,
        });
        setOffers((currentOffers) => [...currentOffers, response.data.offer]);
        setOfferAmount('');
        setShowOfferSheet(false);
        toast.success(t('messages.offer_sent'));
      } catch (error) {
        toast.error(error.response?.data?.message || t('messages.offer_failed'));
        return;
      }

      try {
        await refreshWorkflow();
      } catch {
        toast.error(t('messages.failed_messages'));
      }
      loadConversations()
        .catch(() => toast.error(t('messages.failed_conversations')));
    } finally {
      setWorkflowLoading(false);
    }
  };

  const withdrawOffer = async (offerId) => {
    if (workflowLoading) return;
    setWorkflowLoading(true);
    try {
      await api.delete(`/messages/offers/${offerId}`);
      await refreshWorkflow();
      await loadConversations();
      toast.success('Offer withdrawn.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not withdraw this offer.');
    } finally { setWorkflowLoading(false); }
  };

  const submitCounterOffer = async (event, offerId) => {
    event.preventDefault();
    if (!counterOfferAmount || workflowLoading) return;
    setWorkflowLoading(true);
    try {
      await api.post(`/messages/offers/${offerId}/counter`, { amount: counterOfferAmount });
      setCounterOfferId(null);
      setCounterOfferAmount('');
      await refreshWorkflow();
      await loadConversations();
      toast.success('Counter offer sent.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not send counter offer.');
    } finally {
      setWorkflowLoading(false);
    }
  };

  const respondToOffer = async (offerId, action) => {
    setWorkflowLoading(true);
    try {
      await api.put(`/messages/offers/${offerId}/respond`, { action });
      await refreshWorkflow();
      await loadConversations();
    } catch (error) {
      toast.error(error.response?.data?.message || t('messages.offer_response_failed'));
    } finally {
      setWorkflowLoading(false);
    }
  };

  const confirmPurchase = async () => {
    if (!sale) return;
    setWorkflowLoading(true);
    try {
      await api.put(`/messages/sales/${sale.id}/confirm`);
      await refreshWorkflow();
      await loadConversations();
    } catch (error) {
      toast.error(error.response?.data?.message || t('messages.confirm_failed'));
    } finally {
      setWorkflowLoading(false);
    }
  };

  const cancelPurchase = async (event) => {
    event.preventDefault();
    if (!sale || !saleCancellationReason) return;
    if (!window.confirm(t('messages.cancel_sale_confirm'))) return;
    setWorkflowLoading(true);
    try {
      await api.put(`/messages/sales/${sale.id}/cancel`, {
        reason: saleCancellationReason,
        details: saleCancellationDetails,
      });
      setShowSaleCancellation(false);
      setSaleCancellationReason('');
      setSaleCancellationDetails('');
      await refreshWorkflow();
      await loadConversations();
      toast.success(t('messages.sale_cancelled'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('messages.cancel_sale_failed'));
    } finally {
      setWorkflowLoading(false);
    }
  };

  const getCancellationReasonLabel = (reason) => {
    const aliases = {
      handover_payment_issue: 'messages.cancel_reason_handover',
      seller_cancelled: 'messages.cancel_reason_seller_changed_mind',
      buyer_cancelled: 'messages.cancel_reason_buyer_changed_mind',
    };
    const key = aliases[reason] || `messages.cancel_reason_${reason}`;
    const translated = t(key);
    if (translated && translated !== key) return translated;
    return String(reason || '')
      .replace(/_/g, ' ')
      .split(' ')
      .map((word) => word ? word[0].toUpperCase() + word.slice(1) : word)
      .join(' ');
  };

  const publishReview = async (event) => {
    event.preventDefault();
    if (!sale || reviewRating < 1) return;
    setWorkflowLoading(true);
    try {
      await api.post(`/messages/sales/${sale.id}/reviews`, {
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewRating(0);
      setReviewComment('');
      await refreshWorkflow();
      await loadConversations();
      toast.success(t('messages.review_published'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('messages.review_failed'));
    } finally {
      setWorkflowLoading(false);
    }
  };

  const sendMessage = async (event) => {
    event?.preventDefault();
    if (sendingMessageRef.current) return;

    const conversation = activeConversation;
    const messageContent = inputDraftRef.current.trim();
    const file = attachmentFile;
    if ((!messageContent && !file) || !conversation) return;

    sendingMessageRef.current = true;
    setLoading(true);
    try {
      let response;
      let attachmentUrl = null;
      if (conversation.type === 'admin') {
        response = await api.post(`/messages/admin-conversations/${conversation.admin_conversation_id}/messages`, {
          content: messageContent,
        });
      } else {
        if (file) {
          const upload = await api.post('/messages/attachments', {
            listing_id: conversation.listing_id,
            receiver_id: conversation.other_user_id,
            image: await fileToDataUrl(file),
          });
          attachmentUrl = upload.data.attachment_url;
        }
        response = await api.post('/messages', {
          listing_id: conversation.listing_id,
          receiver_id: conversation.other_user_id,
          content: messageContent,
          attachment_url: attachmentUrl,
        });
      }
      const newMessage = response.data.message || {
        id: Date.now().toString(),
        content: messageContent,
        attachment_url: attachmentUrl,
        sender_id: user.id,
        created_at: new Date().toISOString(),
        sender_name: user.name,
      };

      setMessages((currentMessages) => [...currentMessages, newMessage]);
      lastMessageIdRef.current = newMessage.id;
      inputDraftRef.current = '';
      setInput('');
      setAttachmentFile(null);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (conversation.type !== 'admin') {
        api.post('/messages/typing', {
          listing_id: conversation.listing_id,
          other_user_id: conversation.other_user_id,
          is_typing: false,
        }).catch(() => {});
      }
      loadConversations().catch(() => toast.error(t('messages.failed_conversations')));
    } catch (error) {
      toast.error(error.response?.data?.message || t('messages.failed_send'));
    } finally {
      sendingMessageRef.current = false;
      setLoading(false);
    }
  };

  const submitMessageReport = async (event) => {
    event.preventDefault();
    if (!reportingMessage || !messageReportReason) return;
    setMessageReportSubmitting(true);
    try {
      await api.post(`/messages/${encodeURIComponent(reportingMessage.id)}/report`, {
        reason: messageReportReason,
        details: messageReportDetails,
      });
      toast.success(t('report.message_success'));
      setReportingMessage(null);
      setMessageReportReason('');
      setMessageReportDetails('');
    } catch (error) {
      toast.error(error.response?.data?.message || t('report.submit_failed'));
    } finally {
      setMessageReportSubmitting(false);
    }
  };

  const filteredConversations = conversations.filter((conversation) =>
    (conversation.other_user_name || 'User').toLowerCase().includes(query.toLowerCase())
    || (conversation.listing_title || '').toLowerCase().includes(query.toLowerCase())
  );
  const isAdminConversation = activeConversation?.type === 'admin';

  // Messages and transaction activity share one chronological timeline.
  // Workflow timestamps come from the persisted offer/sale records so both
  // participants see the same event time after refresh or reconnect.
  const timelineItems = [
    ...messages.map((message) => ({
      type: 'message',
      id: `message-${message.id}`,
      timestamp: message.created_at,
      data: message,
    })),
    ...(!isAdminConversation ? offers.map((offer) => ({
      type: 'offer',
      id: `offer-${offer.id}`,
      // Pending offers are timestamped when submitted; once acted on, the card
      // moves to the exact response time so its displayed status is chronological.
      timestamp: offer.status === 'pending' ? offer.created_at : (offer.updated_at || offer.created_at),
      data: offer,
    })) : []),
    ...(!isAdminConversation && sale ? [{
      type: 'sale',
      id: `sale-${sale.id}`,
      timestamp: sale.status === 'completed'
        ? (sale.completed_at || sale.updated_at || sale.created_at)
        : sale.status === 'cancelled'
          ? (sale.cancelled_at || sale.updated_at || sale.created_at)
          : (sale.buyer_confirmed_at || sale.seller_confirmed_at || sale.created_at),
      data: sale,
    }] : []),
  ].filter((item) => item.timestamp)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      || a.id.localeCompare(b.id));

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden md:flex-row">
      <section className={`${activeConversation ? 'hidden md:flex' : 'flex'} min-h-0 flex-1 flex-col border-r border-gray-200 bg-white md:w-72 md:flex-none lg:w-80`}>
        <div className="border-b border-gray-200 p-3">
          <h1 className="flex items-center gap-2 text-lg font-bold text-gray-900">
            <MessageCircle size={20} className="text-maltablue" /> {t('messages.title')}
          </h1>
          <div className="relative mt-3">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              aria-label={t('messages.search')}
              placeholder={t('messages.search')}
              className="input py-2 pl-9 text-sm"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-2 pb-28 md:pb-2">
          {conversationsLoading ? (
            <ConversationListSkeleton />
          ) : filteredConversations.length === 0 ? (
            <div className="py-10 text-center text-gray-500">
              <p>{conversations.length === 0 ? t('messages.none') : t('messages.none_found')}</p>
              <p className="text-xs">{t('messages.start_from_listings')}</p>
            </div>
          ) : (
            filteredConversations.map((conversation) => (
              <div className="group relative" key={conversation.type === 'admin' ? `admin-${conversation.admin_conversation_id}` : `${conversation.listing_id}-${conversation.other_user_id}`}>
              <button
                type="button"
                onClick={() => selectConversation(conversation)}
                className={`w-full rounded-lg p-2 pr-12 text-left transition-colors hover:bg-gray-50 ${
                  (conversation.type === 'admin'
                    ? activeConversation?.type === 'admin'
                      && activeConversation?.admin_conversation_id === conversation.admin_conversation_id
                    : activeConversation?.listing_id === conversation.listing_id
                      && activeConversation?.other_user_id === conversation.other_user_id)
                    ? 'border border-maltablue/20 bg-maltablue/10'
                    : ''
                }`}
              >
                <span className="flex flex-col gap-2.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-200 ring-1 ring-gray-200">
                      {conversation.other_user_avatar ? (
                        <img
                          src={conversation.other_user_avatar}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User size={20} className="text-gray-500" />
                      )}
                      {Number(conversation.other_user_last_seen) > Date.now() - 120000 && (
                        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" aria-label={t('messages.online')} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">
                        {conversation.other_user_name || t('messages.user')}
                      </span>
                      <span className="mt-0.5 block text-[11px] font-medium text-gray-400">
                    {conversation.type === 'admin' ? t('messages.admin_support') : t('messages.title')}
                  </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-[11px] text-gray-400">{formatDate(new Date(conversation.created_at))}</span>
                      {Number(conversation.unread_count) > 0 && (
                        <span className="min-w-5 rounded-full bg-maltablue px-1.5 py-0.5 text-center text-[10px] font-bold text-white" aria-label={t('messages.unread_count', { count: conversation.unread_count })}>
                          {conversation.unread_count > 99 ? '99+' : conversation.unread_count}
                        </span>
                      )}
                    </span>
                  </span>
                  {conversation.type === 'admin' ? (
                    <span className="flex min-w-0 items-center gap-3 rounded-lg border border-maltablue/10 bg-maltablue/5 p-3 text-xs font-medium text-maltablue">
                      <MessageCircle size={18} />
                      {t('messages.admin_support')}
                    </span>
                  ) : (
                    <span className="flex min-w-0 items-center gap-3 rounded-lg border border-gray-100 bg-gray-50 p-2">
                      <img
                        src={getConversationListingImage(conversation.listing_images) || '/images/listings/listing-placeholder.svg'}
                        alt=""
                        loading="lazy"
                        className="h-12 w-12 shrink-0 rounded-md bg-white object-cover"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-maltablue">{t('messages.listing_context')}</span>
                        <span className="mt-0.5 block truncate text-sm font-semibold leading-snug text-gray-900">
                          {conversation.listing_title || t('messages.view_listing')}
                        </span>
                      </span>
                      <span className="shrink-0 text-gray-400" aria-hidden="true">›</span>
                    </span>
                  )}
                </span>
              </button>
              <button type="button" onClick={(event) => deleteConversation(conversation, event)} aria-label={t('messages.delete_chat')} title={t('messages.delete_chat')} className="absolute right-3 top-3 rounded-lg p-2 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100">
                <Trash2 size={16} />
              </button>
              </div>
            ))
          )}
        </div>
      </section>

      {reportingMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="message-report-title">
          <form onSubmit={submitMessageReport} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="message-report-title" className="text-lg font-bold text-gray-900">{t('report.message_title')}</h2>
              <button type="button" onClick={() => setReportingMessage(null)} aria-label="Close" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
            </div>
            <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600"><p className="mb-1 font-medium text-gray-800">{t('report.message_from', { name: reportingMessage.sender_name || activeConversation?.other_user_name })}</p><p className="line-clamp-3">{reportingMessage.content}</p></div>
            <label className="block text-sm font-medium text-gray-700">{t('report.reason_label')}
              <select required value={messageReportReason} onChange={(event) => setMessageReportReason(event.target.value)} className="input mt-1">
                <option value="">{t('report.select_reason')}</option>
                <option value="scam">{t('report.reason_scam')}</option>
                <option value="harassment">{t('report.reason_harassment')}</option>
                <option value="spam">{t('report.reason_spam')}</option>
                <option value="threats">{t('report.reason_threats')}</option>
                <option value="inappropriate">{t('report.reason_inappropriate')}</option>
                <option value="other">{t('report.reason_other')}</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-gray-700">{t('report.details_optional')}
              <textarea rows={4} maxLength={1000} value={messageReportDetails} onChange={(event) => setMessageReportDetails(event.target.value)} className="input mt-1" placeholder={t('report.message_placeholder')} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportingMessage(null)} className="btn-secondary px-4 py-2">{t('report.cancel')}</button>
              <button type="submit" disabled={messageReportSubmitting || !messageReportReason} className="btn-primary px-4 py-2 disabled:opacity-50">{messageReportSubmitting ? t('report.submitting') : t('report.submit')}</button>
            </div>
          </form>
        </div>
      )}
      {activeConversation ? (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
          <div className="flex items-center justify-between border-b border-gray-200 p-4">
            <button
              type="button"
              onClick={() => setActiveConversation(null)}
              className="mr-4 flex shrink-0 items-center gap-2 text-gray-600 hover:text-maltablue md:hidden"
            >
              <ChevronLeft size={18} /> {t('messages.back')}
            </button>
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-200">
                {activeConversation.other_user_avatar ? (
                  <img
                    src={activeConversation.other_user_avatar}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User size={20} className="text-gray-500" />
                )}
              </div>
              <div className="flex min-w-0 flex-col justify-center gap-0.5">
                <Link
                  to={`/users/${activeConversation.other_user_id}`}
                  className="block truncate text-sm font-bold leading-tight text-gray-900 transition-colors"
                >
                  {activeConversation.other_user_name}
                </Link>
                <p className="block truncate text-xs text-gray-500">
                  {isAdminConversation ? t('messages.admin_support') : activeConversation.listing_title}
                </p>
                <p className={`mt-0.5 flex items-center gap-1 text-[11px] ${isOtherOnline ? 'text-emerald-600' : 'text-gray-400'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${isOtherOnline ? 'bg-emerald-500' : 'bg-gray-300'}`} />
                  {isOtherOnline ? t('messages.online') : t('messages.offline')}
                </p>
              </div>
            </div>
            <button type="button" onClick={blockConversationUser} disabled={blockSubmitting} title="Block user" aria-label="Block user" className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:border-red-200 hover:text-red-700 disabled:opacity-50">
              <Ban size={15} /> Block
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y p-4 pb-[calc(15rem+env(safe-area-inset-bottom))] md:space-y-4 md:pb-4">
            {isAdminConversation ? (
              <div className="flex items-center gap-3 rounded-xl border border-maltablue/15 bg-maltablue/5 p-4 text-sm font-medium text-maltablue">
                <MessageCircle size={20} />
                {t('messages.admin_support')}
              </div>
            ) : (
              <Link
                to={`/listings/${activeConversation.listing_id}`}
                className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3 transition-colors hover:border-maltablue/40 hover:bg-maltablue/5"
                aria-label={`View listing: ${activeConversation.listing_title || 'Listing'}`}
              >
                <img
                  src={getConversationListingImage(activeConversation.listing_images) || '/images/listings/listing-placeholder.svg'}
                  alt=""
                  loading="lazy"
                  className="h-16 w-16 shrink-0 rounded-lg bg-white object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-gray-500">Listing</span>
                  <span className="mt-1 block truncate text-sm font-semibold text-gray-900">{activeConversation.listing_title || 'View listing'}</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-maltablue">View listing <span aria-hidden="true">→</span></span>
                </span>
              </Link>
            )}
            {conversationLoading ? (
              <div role="status" aria-label="Loading messages" className="space-y-5 py-4">
                {[0, 1, 2, 3, 4].map((item) => (
                  <div key={item} className={`flex ${item % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
                    <div className={`w-3/4 max-w-sm space-y-2 rounded-2xl p-4 ${item % 2 === 0 ? 'bg-gray-100' : 'bg-emerald-50'}`}>
                      <div className="h-3 w-full animate-pulse rounded bg-gray-200" />
                      <div className="h-3 w-2/3 animate-pulse rounded bg-gray-200" />
                    </div>
                  </div>
                ))}
                <span className="sr-only">Loading messages…</span>
              </div>
            ) : timelineItems.length === 0 && !purchaseInProgress ? (
              <div className="flex min-h-full flex-col items-center justify-center gap-6 text-center">
                <div className="text-gray-500">
                  <p>{t('messages.no_messages')}</p>
                  <p className="text-xs">{t('messages.choose_suggestion')}</p>
                </div>
                <div className="w-full max-w-md">
                  <p className="mb-2 text-xs font-medium text-gray-500">{t('messages.suggested')}</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTED_MESSAGES.map((message) => (
                      <button
                        key={message}
                        type="button"
                        onClick={() => { const suggestedMessage = t(message); inputDraftRef.current = suggestedMessage; setInput(suggestedMessage); }}
                        disabled={loading}
                        className="rounded-full border border-gray-200 bg-white px-3 py-2 text-left text-xs text-gray-700 transition-colors hover:border-maltablue hover:bg-maltablue/5 disabled:opacity-50"
                      >
                        {t(message)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              timelineItems.map((item) => {
                if (item.type === 'message') {
                  const message = item.data;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-end gap-2 ${message.sender_id === user.id ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 shadow-sm sm:max-w-[76%] ${
                        message.sender_id === user.id
                          ? 'rounded-tr-md bg-maltablue text-white'
                          : 'rounded-tl-md bg-gray-100 text-gray-900'
                      }`}>
                        {message.attachment_url && (
                          <a href={message.attachment_url} target="_blank" rel="noreferrer" className="mb-2 block">
                            <img src={message.attachment_url} alt={t('messages.image_attachment_alt')} loading="lazy" className="max-h-64 max-w-full rounded-lg object-contain" />
                          </a>
                        )}
                        {message.content && (
                          <p className="whitespace-pre-wrap text-sm">
                            {SUGGESTED_MESSAGES.includes(message.content) ? t(message.content) : message.content}
                          </p>
                        )}
                        <span className="mt-1 block text-[10px] opacity-60">
                          {formatTime(new Date(message.created_at), { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      {!isAdminConversation && message.sender_id !== user.id && (
                        <button
                          type="button"
                          onClick={() => { setReportingMessage(message); setMessageReportReason(''); setMessageReportDetails(''); }}
                          aria-label="Report message"
                          title="Report message"
                          className="mb-1 rounded-full p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Flag size={15} />
                        </button>
                      )}
                    </div>
                  );
                }

                if (item.type === 'offer') {
                  const offer = item.data;
                  const isOfferCreator = (offer.created_by || offer.buyer_id) === user.id;
                  const isBuyerOffer = (offer.created_by || offer.buyer_id) === offer.buyer_id;
                  return (
                    <div key={item.id} className="flex justify-start">
                      <div className={`w-full max-w-[92%] rounded-2xl border p-4 shadow-sm ${offer.withdrawn_at ? 'border-gray-200 bg-gray-50' : 'border-emerald-200 bg-emerald-50/70'}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                              {isBuyerOffer ? t('messages.offer_label') : t('messages.counter_offer_label')}
                            </p>
                            <p className="mt-1 text-lg font-bold text-gray-900">
                              {t('messages.offer_value', { amount: formatCurrency(offer.amount) })}
                            </p>
                          </div>
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-700">
                            {offer.withdrawn_at ? t('messages.offer_withdrawn') : t(`messages.offer_${offer.status}`)}
                          </span>
                        </div>
                        {offer.status === 'pending' && (!sale || sale.status === 'cancelled') && !purchaseInProgress && (
                          <>
                            {isOfferCreator && (
                              <div className="mt-3">
                                <button type="button" onClick={() => withdrawOffer(offer.id)} disabled={workflowLoading} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                                  Withdraw offer
                                </button>
                              </div>
                            )}
                            {user.id === activeConversation.seller_id && isBuyerOffer && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button type="button" onClick={() => respondToOffer(offer.id, 'accept')} disabled={workflowLoading || listingStatus !== 'active'} className="rounded-lg bg-maltablue px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                                  {t('messages.accept_offer')}
                                </button>
                                <button type="button" onClick={() => { setCounterOfferId(counterOfferId === offer.id ? null : offer.id); setCounterOfferAmount(String(offer.amount)); }} disabled={workflowLoading} className="rounded-lg border border-maltablue px-3 py-2 text-sm font-medium text-maltablue disabled:opacity-50">
                                  Counter offer
                                </button>
                                <button type="button" onClick={() => respondToOffer(offer.id, 'decline')} disabled={workflowLoading} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-50">
                                  {t('messages.decline_offer')}
                                </button>
                              </div>
                            )}
                            {user.id === activeConversation.buyer_id && !isBuyerOffer && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button type="button" onClick={() => respondToOffer(offer.id, 'accept')} disabled={workflowLoading || listingStatus !== 'active'} className="rounded-lg bg-maltablue px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                                  Accept counter offer
                                </button>
                                <button type="button" onClick={() => respondToOffer(offer.id, 'decline')} disabled={workflowLoading} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-50">
                                  Decline
                                </button>
                              </div>
                            )}
                            {counterOfferId === offer.id && user.id === activeConversation.seller_id && (
                              <form onSubmit={(event) => submitCounterOffer(event, offer.id)} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-maltablue/20 bg-white p-3">
                                <label className="min-w-36 flex-1 text-xs font-medium text-gray-700">
                                  Your counter offer
                                  <input type="number" min="0.01" step="0.01" required value={counterOfferAmount} onChange={(event) => setCounterOfferAmount(event.target.value)} className="input mt-1 py-2 text-base" disabled={workflowLoading} />
                                </label>
                                <button type="submit" disabled={workflowLoading || !counterOfferAmount} className="rounded-lg bg-maltablue px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Send counter offer</button>
                                <button type="button" onClick={() => { setCounterOfferId(null); setCounterOfferAmount(''); }} disabled={workflowLoading} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700">Cancel</button>
                              </form>
                            )}
                          </>
                        )}
                        <span className="mt-3 block text-[10px] text-gray-500">
                          {formatTime(new Date(item.timestamp), { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  );
                }

                const saleEvent = item.data;
                return (
                  <div key={item.id} className="flex justify-start">
                    <section className="min-w-0 w-full max-w-[96%] space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
                      <div>
                        <h2 className="font-semibold text-gray-900">
                          {saleEvent.status === 'completed' ? t('messages.purchase_complete') : saleEvent.status === 'cancelled' ? t('messages.sale_cancelled') : t('messages.purchase_in_progress')}
                        </h2>
                        <p className="mt-1 text-sm text-gray-700">
                          {t('messages.offer_value', { amount: formatCurrency(saleEvent.offer_amount) })}
                        </p>
                      </div>
                      {saleEvent.status === 'cancelled' ? (
                        <div className="min-w-0 w-full max-w-full space-y-3 rounded-xl border border-red-100 bg-white p-3">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('messages.cancelled_reason_label')}</p>
                            <p className="mt-1 break-words text-sm font-medium leading-relaxed text-gray-800 [overflow-wrap:anywhere]">
                              {getCancellationReasonLabel(saleEvent.cancellation_reason)}
                            </p>
                          </div>
                          {saleEvent.cancellation_details && (
                            <div className="min-w-0 border-t border-gray-100 pt-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('messages.cancelled_reason_details')}</p>
                              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700 [overflow-wrap:anywhere]">{saleEvent.cancellation_details}</p>
                            </div>
                          )}
                        </div>
                      ) : saleEvent.status === 'completed' ? (
                        <ReviewForm
                          t={t}
                          sale={saleEvent}
                          reviews={reviews}
                          userId={user.id}
                          rating={reviewRating}
                          onRatingChange={setReviewRating}
                          comment={reviewComment}
                          onCommentChange={setReviewComment}
                          onSubmit={publishReview}
                          loading={workflowLoading}
                        />
                      ) : (
                        <>
                          <p className="text-sm text-gray-700">{t('messages.waiting_confirmation')}</p>
                          <div className="flex flex-wrap gap-2 text-xs">
                            <span className="rounded-full bg-white px-2.5 py-1">
                              {saleEvent.seller_confirmed_at ? t('messages.confirmation_seller_done') : t('messages.confirmation_seller_waiting')}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-1">
                              {saleEvent.buyer_confirmed_at ? t('messages.confirmation_buyer_done') : t('messages.confirmation_buyer_waiting')}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {!(user.id === saleEvent.buyer_id ? saleEvent.buyer_confirmed_at : saleEvent.seller_confirmed_at) && (
                              <button type="button" onClick={confirmPurchase} disabled={workflowLoading || saleEvent.status !== 'awaiting_confirmation'} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                                {t('messages.confirm_purchase')}
                              </button>
                            )}
                            {saleEvent.status === 'awaiting_confirmation' && (
                              <>
                                {!showSaleCancellation ? (
                                  <button type="button" onClick={() => setShowSaleCancellation(true)} disabled={workflowLoading} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">
                                    {user.id === saleEvent.buyer_id ? t('messages.cancel_purchase') : t('messages.cancel_sale')}
                                  </button>
                                ) : (
                                  <form onSubmit={cancelPurchase} className="w-full space-y-3 rounded-lg border border-red-200 bg-white p-3">
                                    <label className="block text-sm font-medium text-gray-800" htmlFor="sale-cancellation-reason">
                                      {t('messages.cancel_sale_reason')}
                                    </label>
                                    <select id="sale-cancellation-reason" required value={saleCancellationReason} onChange={(event) => setSaleCancellationReason(event.target.value)} className="input w-full" disabled={workflowLoading}>
                                      <option value="">{t('messages.choose_cancel_reason')}</option>
                                      {user.id === saleEvent.buyer_id ? (
                                        <>
                                          <option value="seller_no_show">{t('messages.cancel_reason_seller_no_show')}</option>
                                          <option value="seller_cancelled">{t('messages.cancel_reason_seller_changed_mind')}</option>
                                          <option value="item_unavailable">{t('messages.cancel_reason_item_unavailable')}</option>
                                          <option value="item_damaged">{t('messages.cancel_reason_item_damaged')}</option>
                                          <option value="handover_payment_issue">{t('messages.cancel_reason_handover')}</option>
                                          <option value="other">{t('messages.cancel_reason_other')}</option>
                                        </>
                                      ) : (
                                        <>
                                          <option value="buyer_no_show">{t('messages.cancel_reason_buyer_no_show')}</option>
                                          <option value="buyer_cancelled">{t('messages.cancel_reason_buyer_changed_mind')}</option>
                                          <option value="handover_payment_issue">{t('messages.cancel_reason_handover')}</option>
                                          <option value="other">{t('messages.cancel_reason_other')}</option>
                                        </>
                                      )}
                                    </select>
                                    {saleCancellationReason === 'other' && (
                                      <textarea value={saleCancellationDetails} onChange={(event) => setSaleCancellationDetails(event.target.value)} maxLength={500} required rows={3} placeholder={t('messages.cancel_reason_details')} className="input w-full" disabled={workflowLoading} />
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                      <button type="submit" disabled={workflowLoading || !saleCancellationReason || (saleCancellationReason === 'other' && !saleCancellationDetails.trim())} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                                        {t('messages.confirm_cancel_sale')}
                                      </button>
                                      <button type="button" onClick={() => { setShowSaleCancellation(false); setSaleCancellationReason(''); setSaleCancellationDetails(''); }} disabled={workflowLoading} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700">
                                        {t('messages.cancel_sale_close')}
                                      </button>
                                    </div>
                                  </form>
                                )}
                              </>
                            )}
                          </div>
                        </>
                      )}
                      <span className="block text-[10px] text-gray-500">
                        {formatTime(new Date(item.timestamp), { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </section>
                  </div>
                );
              })
            )}
          </div>

          <div className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] w-full border-t border-gray-200 bg-white p-3 shadow-[0_-4px_14px_rgba(15,23,42,0.04)] md:static md:z-20 md:mb-0 md:w-auto md:shrink-0 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {isOtherTyping && (
              <p className="mb-2 text-xs font-medium text-gray-500" role="status">{activeConversation.other_user_name} {t('messages.typing')}</p>
            )}
            {attachmentPreview && (
              <div className="mb-2 flex items-center gap-3 rounded-lg bg-gray-50 p-2">
                <img src={attachmentPreview} alt={t('messages.image_preview')} className="h-14 w-14 rounded-md object-cover" />
                <span className="min-w-0 flex-1 truncate text-xs text-gray-600">{attachmentFile?.name}</span>
                <button type="button" onClick={() => setAttachmentFile(null)} aria-label={t('messages.remove_image')} className="rounded-full p-1 text-gray-500 hover:bg-gray-200"><X size={16} /></button>
              </div>
            )}
            <div className="flex items-center gap-2">
              {!isAdminConversation && (
                <>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    id="message-image-upload"
                    onChange={handleAttachmentChange}
                    disabled={loading}
                  />
                  <label htmlFor="message-image-upload" title={t('messages.attach_image')} className={`cursor-pointer rounded-lg border border-gray-200 p-2.5 text-gray-500 hover:bg-gray-50 ${loading ? 'pointer-events-none opacity-50' : ''}`}>
                    <ImageIcon size={19} />
                  </label>
                </>
              )}
              {(user.id === activeConversation.buyer_id || user.id === activeConversation.seller_id)
                && (!sale || sale.status === 'cancelled')
                && !purchaseInProgress
                && (listingStatus === 'active' || sale?.status === 'cancelled')
                && !offers.some((offer) => offer.status === 'pending') && (
                  <button
                    type="button"
                    onClick={() => setShowOfferSheet(true)}
                    disabled={workflowLoading}
                    aria-label={t('messages.make_offer')}
                    title={t('messages.make_offer')}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Tag size={19} />
                  </button>
              )}
              <input
                type="text"
                value={input}
                onChange={(event) => handleMessageInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={t('messages.type')}
                aria-label={t('messages.type')}
                className="input flex-1 py-2"
                disabled={loading}
              />
              <button
                type="button"
                onClick={sendMessage}
                disabled={loading || (!input.trim() && !attachmentFile)}
                aria-label={t('messages.send')}
                className="btn-primary px-6 py-2"
              >
                <Send size={18} />
              </button>
            </div>
          </div>

          {showOfferSheet
            && (user.id === activeConversation.buyer_id || user.id === activeConversation.seller_id)
            && (!sale || sale.status === 'cancelled')
            && !purchaseInProgress
            && listingStatus === 'active'
            && !offers.some((offer) => offer.status === 'pending') && (
              <div
                className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 md:items-center md:p-4"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget && !workflowLoading) setShowOfferSheet(false);
                }}
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="make-offer-title"
                  className="w-full max-w-lg rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl md:rounded-2xl"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <h2 id="make-offer-title" className="text-lg font-bold text-gray-900">{t('messages.make_offer')}</h2>
                    <button
                      type="button"
                      onClick={() => setShowOfferSheet(false)}
                      disabled={workflowLoading}
                      aria-label={t('messages.cancel_sale_close')}
                      className="rounded-full p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                    >
                      <X size={20} />
                    </button>
                  </div>
                  <p className="mb-4 text-sm text-gray-600">{t('messages.offer_amount')}</p>
                  <form onSubmit={makeOffer} className="space-y-4">
                    <label className="block text-sm font-medium text-gray-700">
                      {t('messages.offer_amount')}
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        autoFocus
                        value={offerAmount}
                        onChange={(event) => setOfferAmount(event.target.value)}
                        placeholder={t('messages.offer_amount_placeholder')}
                        className="input mt-1 w-full py-3 text-lg"
                        disabled={workflowLoading}
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setShowOfferSheet(false)}
                        disabled={workflowLoading}
                        className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-700 disabled:opacity-50"
                      >
                        {t('messages.cancel_sale_close')}
                      </button>
                      <button
                        type="submit"
                        disabled={workflowLoading || !offerAmount || Number(offerAmount) <= 0}
                        className="btn-primary flex-1 py-3 disabled:opacity-50"
                      >
                        {workflowLoading ? t('messages.sending_offer') : t('messages.make_offer')}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            )}
        </section>
      ) : (
        <div className="hidden min-h-0 flex-1 items-center justify-center bg-white md:flex">
          <div className="text-center text-gray-500">
            <MessageCircle size={64} className="mx-auto mb-4 opacity-20" />
            <p>{t('messages.select')}</p>
          </div>
        </div>
      )}
    </div>
  );
};

const ReviewForm = ({ t, sale, reviews, userId, rating, onRatingChange, comment, onCommentChange, onSubmit, loading }) => {
  const myReview = reviews.find((review) => review.reviewer_id === userId);
  const sellerReview = reviews.find((review) => review.reviewer_id === sale.seller_id);
  const isSeller = userId === sale.seller_id;

  if (myReview) {
    return <p className="text-sm font-medium text-emerald-800">{t('messages.review_already_posted')}</p>;
  }
  if (!isSeller && !sellerReview) {
    return <p className="text-sm text-gray-700">{t('messages.review_wait_seller')}</p>;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg bg-white p-3">
      <h3 className="font-semibold text-gray-900">
        {t(isSeller ? 'messages.review_buyer' : 'messages.review_seller')}
      </h3>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-gray-700">{t('messages.review_rating')}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onRatingChange(value)}
              aria-label={t('messages.rate_stars', { count: value })}
              aria-pressed={rating === value}
              className="rounded p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-maltablue"
            >
              <Star size={24} className={value <= rating ? 'fill-suqgold text-suqgold' : 'text-gray-300'} />
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium text-gray-700">
        {t('messages.review_comment')}
        <textarea
          rows={3}
          maxLength={1000}
          value={comment}
          onChange={(event) => onCommentChange(event.target.value)}
          placeholder={t('messages.review_placeholder')}
          className="input mt-1"
          disabled={loading}
        />
      </label>
      <button
        type="submit"
        disabled={loading || rating < 1}
        className="rounded-lg bg-maltablue px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {t('messages.publish_review')}
      </button>
    </form>
  );
};

export default Messages;
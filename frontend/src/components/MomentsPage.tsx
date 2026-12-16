import React, { useEffect, useState } from 'react';
import { v1Api } from '../api/v1';
import type { MomentPostRecord } from '../types';
import { AnimeAvatar } from './AnimeAvatar';

interface MomentsPageProps {
  city: string;
  requireLogin: () => boolean;
}

export const MomentsPage: React.FC<MomentsPageProps> = ({ city, requireLogin }) => {
  const [posts, setPosts] = useState<MomentPostRecord[]>([]);
  const [content, setContent] = useState('');
  const [placeName, setPlaceName] = useState('');
  const [openCommentsId, setOpenCommentsId] = useState<number | null>(null);
  const [comments, setComments] = useState<Array<{ id: number; content: string; nickname: string }>>([]);
  const [commentText, setCommentText] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const r = await v1Api.listPosts();
      setPosts(r.posts);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLogin() || !content.trim()) return;
    try {
      await v1Api.createPost({ content: content.trim(), city, placeName: placeName.trim() });
      setContent('');
      setPlaceName('');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '发布失败');
    }
  };

  const toggleComments = async (postId: number) => {
    if (openCommentsId === postId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(postId);
    const r = await v1Api.getPostComments(postId);
    setComments(r.comments);
  };

  return (
    <div className="cm-page-container" style={{ maxWidth: 860 }}>
      <div className="cm-section-head" style={{ marginTop: 0 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>城市动态 Moments</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            分享旅行见闻、宝藏机位与同频活动瞬间
          </p>
        </div>
      </div>

      <form onSubmit={handlePublish} className="cm-card" style={{ marginBottom: 20 }}>
        <textarea
          className="cm-textarea"
          rows={3}
          placeholder={`记录在 ${city} 的探索瞬间...`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            className="cm-input"
            style={{ flex: 1, minWidth: 180 }}
            placeholder="关联地点名称（可选，如：西湖断桥）"
            value={placeName}
            onChange={(e) => setPlaceName(e.target.value)}
          />
          <button type="submit" className="cm-btn-primary">
            发布城市动态
          </button>
        </div>
      </form>

      {msg && <div style={{ color: '#1d4ed8', fontSize: 13, marginBottom: 12 }}>{msg}</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {posts.map((post) => (
          <div key={post.id} className="cm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AnimeAvatar config={post.avatarConfig} size={40} />
                <div>
                  <strong style={{ fontSize: 14.5 }}>{post.nickname}</strong>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    {post.city} {post.placeName ? `· 📍 ${post.placeName}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="cm-btn-secondary"
                style={{ padding: '4px 10px', fontSize: 11.5 }}
                onClick={async () => {
                  if (!requireLogin()) return;
                  const r = await v1Api.reportTarget('post', post.id, '用户举报不当内容');
                  setMsg(r.message);
                }}
              >
                举报
              </button>
            </div>

            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>{post.content}</p>

            <div style={{ display: 'flex', gap: 10, paddingTop: 6 }}>
              <button
                type="button"
                className={post.likedByMe ? 'cm-btn-primary' : 'cm-btn-secondary'}
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={async () => {
                  if (!requireLogin()) return;
                  await v1Api.likePost(post.id);
                  await load();
                }}
              >
                点赞 ({post.likesCount})
              </button>
              <button
                type="button"
                className="cm-btn-secondary"
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={() => toggleComments(post.id)}
              >
                评论 ({post.commentsCount})
              </button>
              <button
                type="button"
                className={post.favoritedByMe ? 'cm-btn-primary' : 'cm-btn-secondary'}
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={async () => {
                  if (!requireLogin()) return;
                  await v1Api.favoritePost(post.id);
                  await load();
                }}
              >
                {post.favoritedByMe ? '已收藏' : '收藏'}
              </button>
            </div>

            {openCommentsId === post.id && (
              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 12, marginTop: 6 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                  {comments.length === 0 ? (
                    <span style={{ fontSize: 12, color: '#64748b' }}>暂无评论，来抢个沙发吧</span>
                  ) : (
                    comments.map((c) => (
                      <div key={c.id} style={{ fontSize: 12.5 }}>
                        <strong>{c.nickname}：</strong>
                        <span>{c.content}</span>
                      </div>
                    ))
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="cm-input"
                    placeholder="写下你的评论..."
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cm-btn-primary"
                    onClick={async () => {
                      if (!requireLogin() || !commentText.trim()) return;
                      await v1Api.addPostComment(post.id, commentText.trim());
                      setCommentText('');
                      const r = await v1Api.getPostComments(post.id);
                      setComments(r.comments);
                      await load();
                    }}
                  >
                    发送
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

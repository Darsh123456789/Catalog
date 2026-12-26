export type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

export type Catalog = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
};

export type Post = {
  id: string;
  user_id: string;
  catalog_id: string | null;
  caption: string | null;
  image_url: string | null;
  created_at: string;
};

export type Follow = {
  follower_id: string;
  following_id: string;
};

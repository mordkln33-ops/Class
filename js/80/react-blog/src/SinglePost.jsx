import { useEffect, useState } from 'react';
import { useParams } from 'react-router';

export default function SinglePost() {
  const { id } = useParams();
  const [post, setPost] = useState();
  const [comments, setComments] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`https://jsonplaceholder.typicode.com/posts/${id}`)
        if (!response.ok) {
          throw new Error(`${response.status} - ${response.statusText}`);
        }
        const result = await response.json();
        console.log(result);
        setPost(result);
      }
      catch (e) {
        console.error('ooops', e);
      }
    })();
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`https://jsonplaceholder.typicode.com/comments?postId=${Number(id)}`)
        if (!response.ok) {
          throw new Error(`${response.status} - ${response.statusText}`);
        }
        const result = await response.json();
        setComments(result);
        console.log(comments);
      }
      catch (e) {
        console.error('ooops', e);
      }
    })();
  }, [id, comments]);

  if (!post) {
    return <p>Loading...</p>;
  }
  return (
    <>
      <div className="postDivS">
        <h2>{post.title}</h2>
        <p>{post.body}</p>
      </div>
    </>
  )
}

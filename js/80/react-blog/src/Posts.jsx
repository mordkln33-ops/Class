import {useEffect, useState} from 'react';
import { useParams } from 'react-router';

export default function Posts({setcButton}) {
const { id } = useParams();
const [posts, setPosts] = useState([]);
 useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`https://jsonplaceholder.typicode.com/posts?userId=${Number(id)}`)
        if (!response.ok) {
          throw new Error(`${response.status} - ${response.statusText}`);
        }
        const result = await response.json();
        console.log(result);
        setPosts(result);
      }
      catch (e) {
        console.error('ooops', e);
      }
    })();
  }, [id]);
  
  
  return (
    <>
    <div className="userBody">
        {posts.map(p => {
          return (
            <div key={p.id} className="postDiv" onClick={() => {
              console.log('post was clicked');
              setcButton(true);
            }}>
              <div className="postDivI">
                <h2>{p.title}</h2>
                <p>{p.body}</p>
              </div>
            </div>)
        })}
      </div>

    </>
  )
}

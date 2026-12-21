import Header from './Header.jsx'
import Posts from './Posts.jsx';
import Users from './Users'
import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router";

export default function App() {
  const [users, setUsers] = useState([]);
  const [hButton, setHbutton] = useState(false);
  const [cButton, setCbutton] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch('https://jsonplaceholder.typicode.com/users');
        if (!response.ok) {
          throw new Error(`${response.status} - ${response.statusText}`);
        }
        const result = await response.json();
        setUsers(result.map(u => ({ id: u.id, name: u.name, email: u.email, companyName: u.company.name, bs: u.company.bs, catchPhrase: u.company.catchPhrase })));
        console.log(result);
      }
      catch (e) {
        console.error('ooops', e);
      }
    })();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path='/' element={<Header hButton={hButton} cButton={cButton} />}>
          <Route index element={<Users users={users} sethButton={setHbutton}/>} />
          <Route path='posts/:id' element={<Posts setcButton={setCbutton}/>}/>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

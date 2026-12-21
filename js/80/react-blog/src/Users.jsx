import { useNavigate } from 'react-router';

export default function Users({ users, sethButton }) {

  const navigate = useNavigate();

  return (
    <>
      <div className="userBody">
        {users.map(u => {
          return (

            <div key={u.id} className="profileDiv" onClick={() => {
              console.log('profile was clicked');
              navigate(`./posts/${Number(u.id)}`)
              sethButton(true);
            }}>
              <img src={`./images/${u.id}.png`} alt="" className="profImg" />
              <div className="profileDivI">
                <h2>{u.name}</h2>
                <span>{u.email}</span>
                <span>Business info: {u.companyName} : {u.bs}. "{u.catchPhrase}"</span>
              </div>
            </div>)
        })}
      </div>

    </>
  )
}

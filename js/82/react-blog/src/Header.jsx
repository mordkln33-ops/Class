import { Outlet, useLocation, useMatch, useNavigate } from 'react-router';
export default function Header({show, setShow}) {
    const location = useLocation();
    const postPage = useMatch('/post/:id');
    const navigate = useNavigate();
    return (
        <>
            <header>
                <h1>
                    My Blog
                </h1>
                <div class="buttonDiv">

                    {location.pathname !== '/' &&
                        < button className="homeButton" id="homeButton" onClick={()=>{navigate('/')}}>
                            Back to Home
                        </button>
                    }
                    {postPage && !show &&
                        <button className="commentButton" id="commentButton" onClick={() =>{
                            setShow(true);
                        }}>
                            Show Comments
                        </button>
                    }
                    {postPage && show &&
                        <button className="commentButton" id="commentButton" onClick={() =>{
                            setShow(false);
                        }}>
                            Hide Comments
                        </button>
                    }
                    {!postPage && setShow(false)}
                </div>
            </header >
            <Outlet></Outlet>
        </>
    )
}

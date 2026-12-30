import './style.css'
const userArr: User[] = [];
const postArr: Post[] = [];
const blogApp = document.querySelector<HTMLDivElement>('#blogApp');
const commentButton = document.querySelector<HTMLButtonElement>('#commentButton');
const homeButton = document.querySelector<HTMLButtonElement>('#homeButton');
const backButton = document.querySelector<HTMLButtonElement>('#backButton');
let commentsVisible = false;
interface User { id: number, name: string, email: string, phone: string, website: string, company: { name: string, catchPhrase: string, bs: string } };
interface Post { userId: number, id: number, title: string, body: string };
interface Comment { postId: number, id: number, name: string, email: string, body: string }

(async function defaultLoader() {
    const response = await fetch('https://jsonplaceholder.typicode.com/users');
    const result = await response.json();
    result.forEach((u: User) => {
        userArr.push(u);
        createUser(u);
    })
    console.log(userArr)
})();

function createUsers(users: User[]) {
    users.forEach(u => {
        createUser(u);
    })
}

if (homeButton != null) homeButton.addEventListener('click', () => {
    if (blogApp != null) blogApp.innerHTML = '';
    createUsers(userArr);
    homeButton.style.display = 'none';
    if (commentButton != null) commentButton.textContent = 'Show Comments';
    commentsVisible = false;
    if (commentButton != null) commentButton.style.display = 'none';
    if (backButton != null) backButton.style.display = 'none';
});

if (commentButton != null) commentButton.addEventListener('click', () => {
    if (!commentsVisible) {
        commentButton.textContent = 'Hide Comments';
        commentsVisible = true;
        document.querySelectorAll<HTMLDivElement>('.commentDiv').forEach((cd) => {
            cd.style.display = 'flex';
        })
    } else {
        commentButton.textContent = 'Show Comments';
        commentsVisible = false;
        document.querySelectorAll<HTMLDivElement>('.commentDiv').forEach(cd => {
            cd.style.display = 'none';
        })
    }
})

if (backButton != null) backButton.addEventListener('click', () => {
    if (blogApp != null) blogApp.innerHTML = '';
    console.log(postArr);
    postArr.forEach((p: Post) => {
        createPost(p);
    })
    backButton.style.display = 'none';
    if (commentButton != null) commentButton.textContent = 'Show Comments';
    commentsVisible = false;
    if (commentButton != null) commentButton.style.display = 'none'
})

async function loadPosts(id: number) {
    postArr.length = 0;
    if (blogApp != null) blogApp.innerHTML = '';
    try {
        const response = await fetch(`https://jsonplaceholder.typicode.com/posts?userId=${Number(id)}`);
        if (!response.ok) {
            const errorMessage = document.createElement('p');
            errorMessage.textContent = `${response.status} - Posts ${response.statusText}`;
            if (blogApp != null) blogApp.appendChild(errorMessage);
        }
        const result = await response.json();
        console.log(result);
        // postArr.push(result);
        result.forEach((p: Post) => {
            createPost(p);
            postArr.push(p);
        })
    }
    catch (e) { console.error(e) }
};

async function loadComments(id: number) {
    try {
        const response = await fetch(`https://jsonplaceholder.typicode.com/comments?postId=${Number(id)}`);
        if (!response.ok) {
            const errorMessage = document.createElement('p');
            errorMessage.textContent = `${response.status} - Comments ${response.statusText}`;
            if (blogApp != null) blogApp.appendChild(errorMessage);
        }
        const result = await response.json();
        console.log(result);
        result.forEach((c: Comment) => {
            createComment(c);
        }
        )
    } catch (e) { console.error(e) }
};

function createUser(user: User) {
    const userDiv = document.createElement('div');
    userDiv.className = 'profileDiv';
    const userDivI = document.createElement('div');
    userDivI.className = 'profileDivI';
    const id = Number(user.id);
    const profImg = document.createElement('img');
    profImg.className = 'profImg';
    profImg.src = `./images/${id}.png`;
    userDiv.appendChild(profImg);
    const name = document.createElement('h2');
    name.textContent = user.name;
    userDivI.appendChild(name);
    const email = document.createElement('span');
    email.textContent = user.email;
    userDivI.appendChild(email);
    const biz = document.createElement('span');
    biz.textContent = `Business info: ${user.company.name} : ${user.company.bs}. "${user.company.catchPhrase}"`;
    userDivI.appendChild(biz);
    userDiv.addEventListener('click', () => {
        loadPosts(id);
        if (homeButton != null) homeButton.style.display = 'block';
    })
    userDiv.appendChild(userDivI);
    if (blogApp != null) blogApp.appendChild(userDiv);
}

function createPost(post: Post) {
    const postDiv = document.createElement('div');
    postDiv.className = 'postDiv';
    const inPostDiv = document.createElement('div');
    inPostDiv.className = 'postDivI';
    const id = Number(post.id);
    const title = document.createElement('h2');
    title.textContent = post.title;
    inPostDiv.appendChild(title);
    const body = document.createElement('p');
    body.textContent = post.body;
    inPostDiv.appendChild(body);
    postDiv.addEventListener('click', () => {
        createSinglePost(post);
        if (commentButton != null) commentButton.style.display = 'block';
        if (backButton != null) backButton.style.display = 'block';
        loadComments(id);
    })
    postDiv.appendChild(inPostDiv);
    if (blogApp != null) blogApp.appendChild(postDiv);
}

function createComment(comment: Comment) {
    const commentDiv = document.createElement('div');
    commentDiv.className = 'commentDiv';
    const name = document.createElement('h3');
    name.textContent = comment.name;
    commentDiv.appendChild(name);
    const email = document.createElement('span');
    email.textContent = comment.email;
    commentDiv.appendChild(email);
    const body = document.createElement('p');
    body.textContent = comment.body;
    commentDiv.appendChild(body);
    if (blogApp != null) blogApp.appendChild(commentDiv);
}

function createSinglePost(post: Post) {
    if (blogApp != null) blogApp.innerHTML = '';
    const postDiv = document.createElement('div');
    postDiv.className = 'postDivS';
    const title = document.createElement('h2');
    title.textContent = post.title;
    postDiv.appendChild(title);
    const body = document.createElement('p');
    body.textContent = post.body;
    postDiv.appendChild(body);
    if (blogApp != null) blogApp.appendChild(postDiv);
}
